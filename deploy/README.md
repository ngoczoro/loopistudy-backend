# Deploy Loopi Study (Azure for Students + Vercel)

```
https://<tên>.vercel.app   frontend (Vercel, miễn phí)
        │ gọi API, Socket.IO
        ▼
https://<tên>.duckdns.org  máy ảo Azure B1ms (1 lõi, 2 GB RAM, trừ vào tín dụng sinh viên)
   Caddy (HTTPS) ─► backend ─► AI service ─► OpenAI (nếu có khóa)
                       └─► Postgres (trên máy, có backup hằng ngày)
File upload ─► Cloudinary · Gọi video ─► LiveKit (máy Azure của bạn kia)
```

**Chi phí:** 0 đồng tiền túi. Máy ảo trừ vào **100 USD tín dụng Azure for Students** của tài khoản bạn, không cần thẻ.

**Ollama tắt mặc định,** vì máy 2 GB RAM không chạy được. Khi đó:

| `OPENAI_API_KEY` | Ask AI | Quiz, flashcard | Tóm tắt, AI Plan, tìm kiếm thông minh |
|---|---|---|---|
| Để trống (miễn phí) | Trả trích đoạn tài liệu | Câu tạo bằng code | Không dùng được |
| Có khóa | OpenAI trả lời | Có thêm câu do AI viết | Dùng được |

**Nếu dùng OpenAI, bắt buộc đặt trần chi tiêu** tại https://platform.openai.com → Settings → Limits, ví dụ 5 USD/tháng.

**Chỉ một số tài khoản được dùng OpenAI.** Trong `.env` của máy chủ:
```
OPENAI_ACCESS=restricted
OPENAI_ALLOWED_EMAILS=ban@gmail.com,banthan@gmail.com
```
- Admin luôn được dùng. Thêm hoặc bớt người: sửa danh sách rồi chạy `bash deploy/deploy.sh`.
- Người không có trong danh sách vẫn dùng được Ask AI (trả trích đoạn), quiz và flashcard (câu tạo bằng code). Các tính năng chỉ dùng OpenAI (tóm tắt, AI Plan, tìm kiếm thông minh, gợi ý tài liệu) trả **403** với mã `AI_PLAN_REQUIRED`.
- `GET /api/v1/users/me` trả thêm `aiFeatures: { openai: true | false }` để frontend biết tài khoản có quyền hay không.
- **Sau này bán gói:** chỉ cần thêm một rule "đã mua gói" vào `ACCESS_RULES` trong `src/shared/ai/aiAccess.js`. Các tính năng khác không phải sửa.

**Sau khi cài xong:** mỗi lần merge vào `main`, GitHub Actions chạy test rồi tự deploy lên máy ảo. Frontend do Vercel tự build.

Các file trong thư mục này:

| File | Dùng để |
|---|---|
| `../docker-compose.prod.yml` | Ghi đè cấu hình cho production: thêm Caddy, không mở cổng nào khác, Ollama tắt mặc định |
| `Caddyfile` | Cấu hình HTTPS và chuyển tiếp request tới backend |
| `deploy.sh` | Build và chạy lại cả stack trên máy chủ. GitHub Actions cũng gọi script này |
| `backup.sh` | Sao lưu DB (giữ 14 bản gần nhất) và khôi phục |
| `.env.production.example` | Mẫu `.env` cho máy chủ |
| `../.github/workflows/ci-deploy.yml` | Chạy test cho mỗi PR, tự deploy khi merge vào `main` |

---

## Bước 1. Kích hoạt Azure for Students và đặt cảnh báo chi phí

1. Vào https://azure.microsoft.com/free/students, đăng nhập bằng **email trường** và xác minh tư cách sinh viên. Không cần thẻ.
2. Vào https://portal.azure.com, tìm **Education** để xem số tín dụng còn lại.
3. **Đặt cảnh báo:** tìm **Cost Management → Budgets → Add**. Phạm vi là subscription *Azure for Students*. Đặt **Amount 25 USD/tháng**, cảnh báo qua email ở mức 50%, 80% và 100%. Khi tín dụng hết, Azure **tự tắt tài nguyên chứ không trừ tiền**. Cảnh báo giúp bạn biết trước để xử lý.

## Bước 2. Tạo khóa SSH trên máy bạn (PowerShell)

```powershell
ssh-keygen -t ed25519 -f $HOME\.ssh\azure_loopi -N '""'
Get-Content $HOME\.ssh\azure_loopi.pub     # public key, dùng ở bước 3
```

## Bước 3. Tạo máy ảo

Trên https://portal.azure.com, tìm **Virtual machines → Create → Azure virtual machine**.

**Tab Basics**

| Mục | Chọn |
|---|---|
| Subscription | **Azure for Students** |
| Resource group | **Create new** → `loopi-prod` |
| Virtual machine name | `loopi-server` |
| Region | **(Asia Pacific) Southeast Asia** (Singapore). Nếu báo lỗi chính sách vùng (*RequestDisallowedByAzure*), chọn **East Asia** hoặc **Japan East** |
| Availability options | No infrastructure redundancy required |
| Security type | Standard |
| Image | **Ubuntu Server 24.04 LTS – x64 Gen2** |
| Size | **See all sizes** → **B1ms** (1 vCPU, 2 GiB) |
| Authentication type | **SSH public key**, Username `azureuser`, SSH public key source **Use existing public key** → dán nội dung `azure_loopi.pub` |
| Public inbound ports | **Allow selected ports** → chọn **SSH (22), HTTP (80), HTTPS (443)** |

**Tab Disks:** OS disk type **Standard SSD** (rẻ hơn Premium), bật **Delete with VM**.

**Tab Networking:** để mặc định. Public IP mới tạo là loại Standard, IP tĩnh, nên không bị đổi.

**Tab Management:** **tắt Auto-shutdown** nếu muốn web chạy 24/7. Nếu chỉ cần chạy lúc demo thì bật để tiết kiệm tín dụng, nhưng nhớ bật máy lại trước buổi demo.

**Tab Monitoring:** Boot diagnostics chọn **Disable**.

Bấm **Review + create**. Azure hiện giá ước tính mỗi giờ, kiểm tra rồi bấm **Create**. Khi tạo xong, ghi lại **Public IP address**.

**Chi phí ước tính:** máy khoảng 15 USD, IP khoảng 3,6 USD, ổ đĩa khoảng 2,5 USD, tổng **khoảng 21 USD/tháng**. 100 USD đủ dùng khoảng 4–5 tháng nếu chạy 24/7. Theo dõi số thật trong Cost Management.

Nếu quên mở cổng ở bước trên: vào **VM → Networking → Add inbound port rule**, thêm cổng 80 và 443.

## Bước 4. Tên miền miễn phí (DuckDNS)

Vào https://www.duckdns.org, tạo một tên mới, ví dụ `loopi-api`, rồi điền **Public IP** của máy ảo vào ô *current ip*.

## Bước 5. Chuẩn bị máy ảo

```powershell
ssh -i $HOME\.ssh\azure_loopi azureuser@<IP>
```

Trên máy ảo:

```bash
sudo apt update && sudo apt upgrade -y
sudo timedatectl set-timezone Asia/Ho_Chi_Minh

# Swap 2 GB: máy chỉ có 2 GB RAM, thiếu swap thì bước build Docker dễ bị tràn bộ nhớ
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && exit        # thoát rồi SSH vào lại
```

## Bước 6. Lấy code

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github -N ""
cat ~/.ssh/github.pub
```

Thêm public key vừa in ra vào GitHub: vào repo **loopistudy-backend → Settings → Deploy keys → Add deploy key**, chỉ cho quyền đọc. Sau đó:

```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/github\n' >> ~/.ssh/config
git clone git@github.com:ngoczoro/loopistudy-backend.git
cd loopistudy-backend && git checkout main
```

## Bước 7. Tạo `.env` cho production

```bash
cp deploy/.env.production.example .env
nano .env
```

- **Mọi khóa bí mật phải mới**, không dùng lại khóa ở máy dev. Tạo bằng lệnh `openssl rand -hex 32`. Áp dụng cho `DB_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `AI_SERVICE_KEY`, `ADMIN_PASSWORD`.
- Điền `API_DOMAIN` (tên DuckDNS). `FRONTEND_URL` sẽ điền sau ở bước 9.
- Chép các khóa Cloudinary, email, LiveKit từ `.env` của máy dev.
- `OPENAI_API_KEY`: để trống nếu muốn hoàn toàn miễn phí. Nếu điền, nhớ đặt trần chi tiêu.

## Bước 8. Deploy lần đầu

```bash
bash deploy/deploy.sh
```

Lần đầu mất **khoảng 30–40 phút**, vì máy chỉ có 1 lõi để build image và phải tải model embedding. Những lần sau chỉ mất vài phút. Khi xong, kiểm tra:

```bash
curl https://loopi-api.duckdns.org/health
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T backend \
  sh -c 'AI_SERVICE_URL=http://ai-service:5100 PROVIDERS=openai node --input-type=module -' \
  < scripts/ai-service/contract-check.mjs
```

Tài khoản admin được tạo từ `ADMIN_EMAIL` và `ADMIN_PASSWORD`. **Không chạy seeder dữ liệu demo trên production.**

## Bước 9. Deploy frontend lên Vercel

1. Vào https://vercel.com, đăng nhập bằng GitHub, chọn **Add New → Project**, rồi chọn repo **loopi-study-web**.
2. Framework: **Vite** (tự nhận, vì repo có `vercel.json`). Production Branch: `main`.
3. Vào **Environment Variables**, thêm:
   - `VITE_API_BASE_URL` = `https://loopi-api.duckdns.org/api/v1`
   - `VITE_USE_MOCKS` = `false`
4. Bấm **Deploy**, rồi ghi lại địa chỉ, ví dụ `https://loopi-study.vercel.app`.
5. Trên máy chủ, điền địa chỉ đó vào `FRONTEND_URL` trong `.env`, rồi chạy `bash deploy/deploy.sh`. Không điền thì trình duyệt sẽ chặn request vì lỗi CORS.

## Bước 10. Bật tự deploy (GitHub Actions)

1. Tạo một cặp khóa **chỉ dùng cho việc deploy**. Chạy trên máy của bạn:
   ```bash
   ssh-keygen -t ed25519 -f loopi-deploy -N ""
   ```
   Thêm nội dung `loopi-deploy.pub` vào cuối file `~/.ssh/authorized_keys` trên máy chủ.
2. Vào repo **loopistudy-backend → Settings → Secrets and variables → Actions**, thêm các secret:

   | Secret | Giá trị |
   |---|---|
   | `DEPLOY_HOST` | `loopi-api.duckdns.org` |
   | `DEPLOY_USER` | `azureuser` |
   | `DEPLOY_SSH_KEY` | Toàn bộ nội dung file `loopi-deploy` (private key) |
   | `DEPLOY_KNOWN_HOSTS` | Kết quả của lệnh `ssh-keyscan loopi-api.duckdns.org` |
   | `DEPLOY_PATH` | Không bắt buộc. Mặc định là `~/loopistudy-backend` |

3. Không bắt buộc: vào **Settings → Environments → production**, bật *Required reviewers* để mỗi lần deploy phải có người bấm duyệt.

Từ đây:
- **Mỗi PR** vào `da2/develop` hoặc `main` đều được chạy test.
- **Merge vào `main`** thì tự deploy.
- Xóa file `loopi-deploy` trên máy bạn sau khi đã dán vào GitHub.

## Bước 11. Sao lưu hằng ngày

Mở crontab trên máy chủ bằng `crontab -e`, rồi thêm dòng sau để sao lưu lúc 3 giờ sáng mỗi ngày:
```
0 3 * * * cd ~/loopistudy-backend && bash deploy/backup.sh >> deploy/backups/cron.log 2>&1
```
Khôi phục: `bash deploy/backup.sh restore deploy/backups/<file>.sql.gz`.

## Bước 12 (không bắt buộc). Webhook của LiveKit

Nhờ người quản lý server LiveKit thêm webhook trỏ tới `https://loopi-api.duckdns.org/api/v1/calls/livekit-webhook`. Không có webhook thì backend vẫn tự cập nhật trạng thái cuộc gọi bằng vòng quét định kỳ.

---

## Vận hành hằng ngày

```bash
alias dc='docker compose -f docker-compose.yml -f docker-compose.prod.yml'
dc ps                      # trạng thái các container
dc logs -f backend         # log backend (ai-service, caddy tương tự)
dc restart backend         # khởi động lại một service
free -h && df -h /         # RAM, swap và dung lượng ổ đĩa còn trống
```

- **Bản mới bị lỗi:** revert commit trên GitHub (tạo PR revert rồi merge vào `main`), hệ thống tự deploy lại bản cũ. Trường hợp gấp, chạy trên máy chủ: `git reset --hard <commit-cũ> && bash deploy/deploy.sh`.
- **Đổi biến trong `.env`:** sửa xong chạy `bash deploy/deploy.sh`. Frontend thì đổi trong Vercel rồi bấm *Redeploy*.
- **Máy chậm hoặc thiếu RAM:** vào **VM → Size** để nâng lên B2s (2 lõi, 4 GB, khoảng 30 USD/tháng). Muốn chạy Ollama trên server thì cần máy 8 GB trở lên, rồi bật `COMPOSE_PROFILES=ollama` trong `.env`.
- **Tiết kiệm tín dụng:** khi không cần web chạy, vào portal bấm **Stop** máy ảo. IP tĩnh vẫn giữ nguyên, nhưng IP và ổ đĩa vẫn bị tính phí nhỏ.

## Checklist trước buổi demo

- [ ] Máy ảo đang **Running** (nếu đã bật Auto-shutdown thì phải bật lại)
- [ ] `https://<API_DOMAIN>/health` trả `success: true`
- [ ] Mở web Vercel trên điện thoại dùng 4G: đăng nhập, upload tài liệu, Ask AI, tạo quiz
- [ ] Gọi video giữa hai thiết bị (camera chỉ hoạt động trên HTTPS)
- [ ] `FRONTEND_URL` khớp đúng địa chỉ Vercel
- [ ] Có ít nhất một bản sao lưu trong `deploy/backups/`
- [ ] Mọi khóa bí mật trên máy chủ khác với khóa ở máy dev
- [ ] Nếu dùng OpenAI: đã đặt trần chi tiêu
