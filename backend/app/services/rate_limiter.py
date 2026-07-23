"""Quota, retry và model fallback dùng chung cho mọi lệnh gọi Gemini.

Mục tiêu của module này là tránh hai lỗi khó chịu nhất khi chạy local:
- giữ semaphore trong lúc ngủ, khiến toàn bộ hàng đợi đứng im;
- che mất lỗi gốc bằng một thông báo chung chung sau nhiều lần retry.
"""

from __future__ import annotations

import asyncio
import os
import re
import time
from dataclasses import dataclass
from datetime import date
from typing import Any

from google import genai


# Đây là nhịp gọi bảo thủ ở phía ứng dụng, KHÔNG phải cam kết quota từ Google.
# Có thể ghi đè bằng biến môi trường, ví dụ GEMINI_RPM_GEMINI_3_5_FLASH=10.
MODEL_RPM_LIMITS = {
    "gemini-3.5-flash": 6,
    "gemini-3.1-pro-preview": 2,
    "gemini-3.1-flash-lite": 10,
    "gemini-2.5-pro": 2,
    "gemini-2.5-flash": 6,
    "gemini-2.5-flash-lite": 10,
}
DEFAULT_RPM_LIMIT = 5

MODEL_CONCURRENCY_LIMITS = {
    "gemini-3.5-flash": 2,
    "gemini-3.1-pro-preview": 1,
    "gemini-3.1-flash-lite": 2,
    "gemini-2.5-pro": 1,
    "gemini-2.5-flash": 2,
    "gemini-2.5-flash-lite": 2,
}
DEFAULT_CONCURRENCY = 1


_RETRY_SECONDS_PATTERNS = [
    re.compile(r"retry in\s+(\d+(?:\.\d+)?)\s*s", re.IGNORECASE),
    re.compile(r"retryDelay['\"]?\s*:\s*['\"](\d+(?:\.\d+)?)s", re.IGNORECASE),
    re.compile(r"retry_after['\"]?\s*[:=]\s*['\"]?(\d+(?:\.\d+)?)", re.IGNORECASE),
]


@dataclass
class GeminiCallError(Exception):
    model: str
    kind: str
    detail: str
    retry_after: float | None = None

    def __str__(self) -> str:
        prefix = {
            "daily_quota": "đã hết quota ngày hoặc model không có quota ở tier hiện tại",
            "rate_limit": "đang chạm giới hạn tạm thời",
            "overloaded": "máy chủ Google đang quá tải",
            "model_unavailable": "model không còn khả dụng hoặc sai model ID",
            "auth": "API key không hợp lệ hoặc không có quyền",
        }.get(self.kind, "gọi Gemini thất bại")
        return f"{self.model}: {prefix}. Chi tiết: {self.detail}"


class QuotaManager:
    """Giới hạn nhịp gọi cục bộ theo cửa sổ trượt 60 giây."""

    def __init__(self, rpm_limit: int):
        self.rpm_limit = max(1, rpm_limit)
        self.request_timestamps: list[float] = []
        self.lock = asyncio.Lock()

    async def wait_for_capacity(self) -> None:
        while True:
            async with self.lock:
                now = time.monotonic()
                self.request_timestamps = [t for t in self.request_timestamps if now - t < 60]
                if len(self.request_timestamps) < self.rpm_limit:
                    self.request_timestamps.append(now)
                    return
                wait_time = max(0.1, 60 - (now - self.request_timestamps[0]))
            # Không giữ lock trong lúc ngủ.
            print(f"[QuotaManager] Chờ {wait_time:.1f}s để giữ nhịp gọi an toàn...")
            await asyncio.sleep(wait_time)


class DailyUsageTracker:
    """Chỉ theo dõi request đã thành công và model bị API báo hết quota ngày.

    Không tự đoán RPD bằng số hardcode vì quota thực tế thay đổi theo project/tier.
    """

    def __init__(self):
        self.counts: dict[str, int] = {}
        self.depleted: dict[str, bool] = {}
        self.current_date = date.today()

    def _check_reset(self) -> None:
        today = date.today()
        if today != self.current_date:
            self.counts = {}
            self.depleted = {}
            self.current_date = today

    def record(self, model: str) -> None:
        self._check_reset()
        self.counts[model] = self.counts.get(model, 0) + 1

    def mark_depleted(self, model: str) -> None:
        self._check_reset()
        self.depleted[model] = True
        print(f"[DailyUsageTracker] Đánh dấu '{model}' không dùng được cho phần còn lại của phiên hôm nay.")

    def is_available(self, model: str) -> bool:
        self._check_reset()
        return not self.depleted.get(model, False)

    def snapshot(self) -> dict[str, Any]:
        self._check_reset()
        return {"date": self.current_date.isoformat(), "successful_requests": dict(self.counts), "depleted": dict(self.depleted)}


_quota_managers: dict[str, QuotaManager] = {}
_semaphores: dict[str, asyncio.Semaphore] = {}
daily_usage = DailyUsageTracker()


def _env_key_for_model(model: str) -> str:
    normalized = re.sub(r"[^A-Z0-9]+", "_", model.upper()).strip("_")
    return f"GEMINI_RPM_{normalized}"


def get_quota_manager(model: str) -> QuotaManager:
    if model not in _quota_managers:
        env_value = os.getenv(_env_key_for_model(model))
        rpm = int(env_value) if env_value and env_value.isdigit() else MODEL_RPM_LIMITS.get(model, DEFAULT_RPM_LIMIT)
        _quota_managers[model] = QuotaManager(rpm)
    return _quota_managers[model]


def get_semaphore(model: str) -> asyncio.Semaphore:
    if model not in _semaphores:
        _semaphores[model] = asyncio.Semaphore(MODEL_CONCURRENCY_LIMITS.get(model, DEFAULT_CONCURRENCY))
    return _semaphores[model]


def extract_retry_seconds(error_msg: str) -> float | None:
    for pattern in _RETRY_SECONDS_PATTERNS:
        match = pattern.search(error_msg)
        if match:
            return float(match.group(1))
    return None


def _is_daily_quota(error_msg: str) -> bool:
    msg = error_msg.lower()
    indicators = (
        "perday",
        "per day",
        "daily",
        "requestsperday",
        "requests_per_day",
        "generatecontentfreerequests",
        "generate_requests_per_day",
    )
    return any(token in msg for token in indicators)


def _classify_error(model: str, exc: Exception) -> GeminiCallError:
    detail = str(exc).strip() or exc.__class__.__name__
    lowered = detail.lower()
    retry_after = extract_retry_seconds(detail)

    if "401" in lowered or "403" in lowered or "api_key_invalid" in lowered or "permission_denied" in lowered:
        kind = "auth"
    elif "404" in lowered or "not_found" in lowered or "model is not found" in lowered or "model not found" in lowered:
        kind = "model_unavailable"
    elif "429" in lowered or "resource_exhausted" in lowered:
        kind = "daily_quota" if _is_daily_quota(detail) else "rate_limit"
    elif any(token in lowered for token in ("503", "unavailable", "500", "internal", "deadline_exceeded", "timeout")):
        kind = "overloaded"
    else:
        kind = "other"

    return GeminiCallError(model=model, kind=kind, detail=detail, retry_after=retry_after)


async def generate_with_retry(
    client: genai.Client,
    model: str,
    prompt: str,
    label: str = "",
    max_retries: int = 4,
    **kwargs: Any,
):
    """Gọi Gemini có retry ngắn gọn và giữ nguyên lỗi gốc.

    Semaphore chỉ bao quanh request thật. Mọi thời gian chờ đều diễn ra sau khi đã
    nhả semaphore để một request lỗi không khóa cả hàng đợi.
    """

    quota = get_quota_manager(model)
    sem = get_semaphore(model)
    last_error: GeminiCallError | None = None

    for attempt in range(1, max_retries + 1):
        await quota.wait_for_capacity()
        try:
            async with sem:
                return await client.aio.models.generate_content(
                    model=model,
                    contents=prompt,
                    **kwargs,
                )
        except Exception as exc:  # SDK có nhiều kiểu exception tùy phiên bản
            error = _classify_error(model, exc)
            last_error = error

            if error.kind in {"auth", "model_unavailable", "other", "daily_quota"}:
                raise error from exc

            if attempt >= max_retries:
                break

            if error.kind == "rate_limit":
                # Khi API cho biết chính xác thời gian retry thì nghe theo. Nếu không,
                # chỉ thử lại ngắn, không bắt người dùng đợi 8 vòng mù mờ.
                wait_time = min((error.retry_after or (6 * attempt)) + 1.0, 75.0)
                reason = "rate limit"
            else:
                wait_time = min(4 * (2 ** (attempt - 1)), 30.0)
                reason = "server quá tải"

            print(f"[{label or model}] {reason}, thử {attempt}/{max_retries}; chờ {wait_time:.1f}s...")
            await asyncio.sleep(wait_time)

    assert last_error is not None
    raise last_error


async def generate_with_fallback(
    client: genai.Client,
    candidate_models: list[str],
    prompt: str,
    label: str = "",
    max_retries_per_model: int = 3,
    **kwargs: Any,
):
    """Thử model theo đúng thứ tự ưu tiên, tự chuyển model khi model trước lỗi."""

    models = list(dict.fromkeys(m.strip() for m in candidate_models if m and m.strip()))
    if not models:
        models = ["gemini-3.5-flash"]

    failures: list[str] = []
    for model in models:
        if not daily_usage.is_available(model):
            failures.append(f"{model}: đã bị đánh dấu hết quota trong phiên")
            continue

        try:
            response = await generate_with_retry(
                client=client,
                model=model,
                prompt=prompt,
                label=f"{label} ({model})" if label else model,
                max_retries=max_retries_per_model,
                **kwargs,
            )
            daily_usage.record(model)
            return response, model
        except GeminiCallError as error:
            if error.kind == "daily_quota":
                daily_usage.mark_depleted(model)
            failures.append(str(error))
            print(f"[Fallback] {error}")

    readable = " | ".join(failures[-4:])
    raise RuntimeError(f"Tất cả model ưu tiên đều thất bại. {readable}")
