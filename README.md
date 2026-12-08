# Stockly Platform

Stockly là nền tảng SaaS quản lý tồn kho và vận hành kho dành cho doanh nghiệp vừa và nhỏ, hỗ trợ nhiều doanh nghiệp dùng chung hệ thống (multi-tenant). Đây là dự án portfolio fullstack, được xây dựng để thực hành thiết kế backend theo hướng thực tế: đa tenant, phân quyền theo vai trò (RBAC) và quản lý tồn kho bằng giao dịch.

> > **Trạng thái:** Phase 02 hoàn tất – đã có đăng ký/đăng nhập, tổ chức, phân quyền theo vai trò, quản lý thành viên và test cách ly dữ liệu giữa các tổ chức. Tiếp theo: Phase 03 (sản phẩm và kho).

## Công nghệ dự kiến

| Tầng | Công nghệ |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | NestJS, TypeScript |
| Cơ sở dữ liệu | PostgreSQL, Prisma |
| Hạ tầng | Docker Compose, GitHub Actions |

## Cấu trúc dự kiến

```
stockly-platform/
├── backend/          # API server (Phase 01)
├── frontend/         # Ứng dụng web (Phase 01)
├── docs/             # Product brief, ERD, các quyết định kiến trúc
└── docker-compose.yml
```
## Chạy dự án trên máy

Yêu cầu: Node.js 22 trở lên, Docker Desktop.

1. Chạy database:

       docker compose up -d

2. Chạy backend (http://localhost:3000/api, tài liệu API tại /docs):

       cd backend
       copy .env.example .env
       npm install
       npx prisma migrate dev
       npm run start:dev

3. Chạy frontend ở terminal khác (http://localhost:5173):

       cd frontend
       copy .env.example .env
       npm install
       npm run dev
       
## Chạy test

Test đơn vị (nhanh, không cần database):

    cd backend
    npm test

Test tích hợp (chạy trên PostgreSQL thật, database riêng `stockly_test`):

    docker compose up -d
    docker compose exec db psql -U stockly -d postgres -c "CREATE DATABASE stockly_test;"

    # PowerShell: áp dụng migration và seed vào database test (một lần)
    cd backend
    $env:DATABASE_URL = "postgresql://stockly:stockly_dev@localhost:5432/stockly_test?schema=public"
    npx prisma migrate deploy
    npm run db:seed
    Remove-Item Env:DATABASE_URL

    npm run test:e2e

Test tích hợp tự từ chối chạy nếu tên database không kết thúc bằng `_test`, để không xóa nhầm dữ liệu phát triển.

## Tài liệu

- [Product Brief](docs/01-product-brief.md)
- [User Stories](docs/02-user-stories.md)
- [ERD](docs/03-erd.md)
- [Quy ước làm việc](docs/04-conventions.md)
- [Wireframes](docs/05-wireframes.md)
- Các quyết định kiến trúc (ADR): thư mục `docs/adr/`

## Lộ trình

| Phase | Nội dung |
|---|---|
| 00 | Khảo sát, chốt phạm vi, viết tài liệu |
| 01 | Dựng khung dự án, Docker, CI |
| 02 | Xác thực, Organization, RBAC |
| 03 | Sản phẩm và kho |
| 04 | Inventory Engine (ledger, giao dịch) |
| 05 | Mua hàng và chuyển kho |
| 06 | Dashboard và báo cáo |
| 07 | Kiểm thử và hardening |
| 08 | Triển khai và phát hành |

## Liên quan

- Landing page giới thiệu sản phẩm (repo riêng): https://github.com/thienlac123/stockly
- Demo landing page: https://stockly-one-gray.vercel.app/