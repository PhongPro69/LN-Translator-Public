# Hướng dẫn đăng dự án lên GitHub

Tên repository đề xuất: `LN-Translator-Public`

## 1. Tạo repository trống trên GitHub

1. Đăng nhập GitHub.
2. Chọn **New repository**.
3. Repository name: `LN-Translator-Public`.
4. Description gợi ý:

   `A local Gemini-powered light novel translator for EPUB/TXT with Translation Bible, batch translation, editing, autosave, and Word/EPUB export.`

5. Chọn **Public**.
6. Không tick thêm README, `.gitignore` hoặc License vì dự án đã có sẵn.
7. Chọn **Create repository**.

## 2. Đẩy code bằng Git

Mở thư mục `LN-Translator-Public`, bấm vào thanh địa chỉ File Explorer, gõ `cmd` rồi Enter. Sau đó chạy:

```bat
git init -b main
git add .
git status
git commit -m "Initial public release"
git remote add origin https://github.com/TEN_GITHUB_CUA_BAN/LN-Translator-Public.git
git push -u origin main
```

Thay `TEN_GITHUB_CUA_BAN` bằng username GitHub thật.

### Trước khi commit

Trong kết quả `git status`, không được xuất hiện các mục sau:

```text
backend/.env
backend/.venv/
frontend/node_modules/
```

Các mục này đã được `.gitignore` chặn. File được phép xuất hiện là:

```text
backend/.env.example
```

## 3. Nếu Git hỏi tên và email

Chạy một lần:

```bat
git config --global user.name "Vũ Thanh Phong"
git config --global user.email "EMAIL_GITHUB_CUA_BAN"
```

Sau đó chạy lại lệnh commit.

## 4. Nếu GitHub yêu cầu đăng nhập

GitHub có thể mở trình duyệt để xác thực. Hoàn tất đăng nhập rồi chạy lại:

```bat
git push -u origin main
```

## 5. Sau khi đăng xong

Mở repository trên GitHub và kiểm tra:

- README hiển thị đúng.
- Có dòng `© 2026 Vũ Thanh Phong`.
- Không có `backend/.env`, `.venv` hoặc `node_modules`.
- Tab **About** có mô tả dự án.
- Có thể thêm các topic: `react`, `fastapi`, `gemini-api`, `epub`, `translation`, `light-novel`.

## Cập nhật dự án về sau

```bat
git add .
git commit -m "Describe the update"
git push
```
