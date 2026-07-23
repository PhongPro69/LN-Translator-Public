# LN Translator

[Tiếng Việt](README.md) | [English](README_EN.md)

Ứng dụng web chạy localhost, hỗ trợ import light novel từ EPUB/TXT, tạo Translation Bible, dịch chương bằng Gemini API, biên tập kết quả và xuất lại thành Word hoặc EPUB.

**Tác giả:** Vũ Thanh Phong  
**Giấy phép:** MIT  
**Bản quyền:** © 2026 Vũ Thanh Phong

## Tính năng

- Nhập truyện từ file EPUB và TXT.
- Giữ nguyên nội dung thật của từng mục EPUB, không tự đoán số chương theo thứ tự trong file.
- Dịch các chương đã chọn hoặc chạy hàng đợi tự động.
- Ghép tối đa 3 chương trong một lượt với giới hạn an toàn 50.000 ký tự.
- Tạo Translation Bible và bảng thuật ngữ từ nội dung gốc.
- So sánh bản gốc và bản dịch trong trình biên tập hai cột.
- Tìm và thay thế hàng loạt trong các chương đã chọn.
- Tự động lưu dự án trong trình duyệt.
- Sao lưu và khôi phục dự án bằng file JSON.
- Xuất bản dịch sang Word hoặc EPUB.
- Hỗ trợ nhiều model Gemini theo thứ tự ưu tiên.
- Có trình phát BGM cục bộ và nhiều giao diện tùy chọn.

## Yêu cầu hệ thống

- Windows 10 hoặc Windows 11
- Python 3.11 trở lên
- Node.js `^20.19.0` hoặc `>=22.12.0`
- Gemini API key

## Cài đặt nhanh

1. Clone hoặc tải repository về máy.
2. Chạy `setup-project.bat`.
3. Mở file `backend/.env`.
4. Thay `your_api_key_here` bằng Gemini API key của bạn.
5. Chạy `start-all.bat`.
6. Mở `http://localhost:5173`.

Ví dụ nội dung file `.env`:

```env
GEMINI_API_KEY=your_api_key_here
```

## Cài đặt thủ công

### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### Frontend

```powershell
cd frontend
npm ci
npm run dev
```

## Cấu trúc dự án

```text
LN-Translator-Public/
├─ backend/
│  ├─ app/
│  │  ├─ api/routes/
│  │  └─ services/
│  ├─ .env.example
│  └─ requirements.txt
├─ frontend/
│  ├─ public/
│  ├─ src/
│  ├─ package.json
│  └─ package-lock.json
├─ setup-project.bat
├─ start-all.bat
├─ LICENSE
├─ README_EN.md
└─ README.md
```

## Bảo mật

- Không commit file `backend/.env`.
- Không ghi API key trực tiếp vào mã nguồn frontend.
- Nên dùng chức năng Backup JSON trước khi xóa dữ liệu trình duyệt hoặc đổi profile trình duyệt.

## Lưu ý

- Khả năng sử dụng, giá và hạn mức Gemini phụ thuộc vào API project và model được chọn.
- Dự án được thiết kế để chạy cục bộ trên máy người dùng.
- Nên kiểm tra lại bản dịch trước khi xuất bản.
- Chỉ xử lý các nội dung mà bạn có quyền sử dụng hợp pháp.

## Giấy phép

Dự án được phát hành theo giấy phép MIT. Xem chi tiết tại [LICENSE](LICENSE).
