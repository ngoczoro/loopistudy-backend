# Kết quả kiểm thử và đo đạc (giai đoạn 7)

Ngày đo: 02/12/2026. Máy: laptop Intel i7-1255U, RAM 16 GB, không có GPU. Ollama chạy `qwen2.5:3b` bằng CPU, OpenAI dùng `gpt-4.1-mini`. Cách chạy lại từng phần có trong [README.md](README.md#kiểm-thử-với-service-thật).

## 1. Kiểm tra hợp đồng API: 12/12

Chạy `scripts/ai-service/contract-check.mjs` trên stack Docker, với Ollama và OpenAI thật.

| Kiểm tra | Kết quả |
|---|---|
| `GET /health`: không cần khóa, đủ các trường trong API.md | PASS |
| `x-request-id` được trả lại | PASS |
| `GET /info`: 401 khi thiếu khóa hoặc sai khóa, 200 khi đúng khóa, không làm lộ khóa | PASS |
| Lỗi theo đúng định dạng: 404, 400 (JSON hỏng), 413 (body lớn hơn 5 MB) | PASS |
| `POST /v1/embed`: 384 chiều, độ dài vector bằng 1, từ chối 65 đoạn văn bản | PASS |
| `POST /v1/llm/json`, `/v1/llm/chat`, `/v1/llm/chat/stream` với Ollama | PASS (cả 3) |
| Ba endpoint trên với OpenAI | PASS (cả 3) |
| Request sai bị trả 400 trước khi gọi model | PASS |

## 2. Diễn tập sự cố: 10/10

Chạy `scripts/ai-service/failure-drills.mjs` trên một stack Docker riêng. Mỗi kịch bản gửi một câu hỏi Ask AI và tạo một quiz mức Hard gồm 5 câu.

| Kịch bản | Ask AI | Tạo quiz |
|---|---|---|
| 1. Bình thường | Ollama trả lời, 8,5 s | 5 câu, có câu do Ollama viết, 33,9 s |
| 2. Tắt AI service | Trả trích đoạn tài liệu, 15,6 s* | 5 câu tạo bằng code, dưới 1 s |
| 3. AI service bị treo | Câu đầu 10,1 s, sau đó 0 s vì mạch đã ngắt | – |
| 4. Tắt Ollama | OpenAI trả lời, 2,5 s | 5 câu, có câu do OpenAI viết, 3,4 s |
| 5. Tắt cả Ollama lẫn OpenAI | Trả trích đoạn, 0,1 s | 5 câu tạo bằng code, dưới 1 s |

Không kịch bản nào trả lỗi 500.

\* Khi container AI service bị dừng, Docker mất vài giây để báo không tìm thấy tên `ai-service`, nên câu đầu tiên chậm. Sau 3 lỗi, mạch ngắt và các câu sau trả lời ngay.

## 3. Đo tải: trước và sau khi tách

**Cách đo:**
- Dùng `scripts/load/baseline.mjs`: 5 người hỏi Ask AI cùng lúc, đồng thời gọi liên tục `GET /subjects` để xem API thường có bị chậm theo không.
- Mỗi cấu hình chạy 3 lần, xen kẽ nhau. **Xóa cache của Ollama trước mỗi lần đo**, để không lần nào được lợi từ cache của lần trước.
- `monolith`: backend tự tính embedding và tự gọi Ollama hoặc OpenAI (không có `AI_SERVICE_URL`).
- `microservice`: backend đi qua AI service có hàng đợi Ollama.

| | monolith | microservice |
|---|---|---|
| Số lần đo | 3 | 3 |
| Câu trả lời lỗi | 0 | 0 |
| **Người chờ lâu nhất, tính tới chữ đầu tiên** (trung bình) | **63,5 s** | **38,5 s** |
| Người chờ lâu nhất, khoảng dao động giữa các lần | 62,0 – 65,1 s | 34,6 – 42,9 s |
| Thời gian chờ trung vị tới chữ đầu tiên (trung bình) | 61,3 s | 1,0 s |
| Số câu do Ollama / OpenAI / trích đoạn trả lời (tổng 15 câu) | 9 / 4 / 2 | 6 / 3 / 6 |
| Thời gian chờ khi bị chuyển khỏi Ollama | khoảng 62 – 65 s | dưới 2 s |
| `GET /subjects` p95, khi không có tải | 7 ms | 7 ms |
| `GET /subjects` p95, trong lúc hỏi Ask AI | 17 ms | 16 ms |
| `GET /subjects` chậm nhất trong lúc hỏi Ask AI (lần tệ nhất) | 2.131 ms | 430 ms |

**Nhận xét:**
- **Thời gian chờ giảm rõ.** Người chờ lâu nhất giảm từ 63,5 s xuống 38,5 s, khoảng 40%. Trung vị giảm từ 61 s xuống 1 s: phần lớn người dùng có câu trả lời gần như ngay lập tức.
- **Lý do: hàng đợi biết trước khi nào Ollama không kịp.**
  - Trước khi tách, mọi người cùng gửi tới Ollama. Người không được phục vụ phải chờ hết 60 s mới được chuyển sang OpenAI.
  - Sau khi tách, chỉ 1 người chạy và tối đa 1 người chờ (người chờ này là người "chờ lâu nhất" khoảng 35–43 s). Những người còn lại được chuyển đi **ngay**.
- **API thường ít bị ảnh hưởng hơn.** p95 gần như không đổi. Nhưng lần chậm nhất của `GET /subjects` giảm từ 2,1 s xuống 0,4 s, vì việc tính embedding không còn chiếm CPU trong tiến trình backend.
- **Ollama được dùng ít hơn (9 xuống 6 câu).** Đổi lại thời gian chờ ngắn hơn. Khi OpenAI hoạt động bình thường, các câu này sẽ do OpenAI trả lời, nên tốn thêm tiền API.

**Giới hạn của phép đo:**
- **Mạng tới OpenAI chập chờn trong lượt đo thứ 2 và 3** (`fetch failed`). Vì vậy một số câu bị chuyển khỏi Ollama đã nhận trích đoạn thay vì câu trả lời của OpenAI, ở cả hai cấu hình. Chỉ số "người chờ lâu nhất" không bị ảnh hưởng, vì nó đo thời gian tới chữ đầu tiên, bất kể ai trả lời.
- Mỗi cấu hình chỉ đo 3 lần, trên một máy, với một câu hỏi.
- Backend và AI service chạy chung một máy, nên phần lợi về CPU sẽ rõ hơn khi tách ra hai máy.
