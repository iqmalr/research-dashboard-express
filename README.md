# research-dashboard-express

Express API server untuk dashboard riset. Data bisa diambil dari Supabase (real) atau mock generator (untuk dev/testing).

**Production:** https://research-dashboard-express.vercel.app

---

## Setup

```bash
cp .env.example .env
# isi value di .env
npm install
npm run dev      # local dev (auto-reload)
npm start        # local production
```

---

## Environment Variables

| Variable | Keterangan |
|---|---|
| `PORT` | Port server lokal (default: `4000`) |
| `NODE_ENV` | `development` / `production` |
| `SUPABASE_URL` | URL project Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key Supabase |
| `ALLOW_MOCK_SOURCES` | `true` untuk aktifkan endpoint `/api/mock` |
| `MOCK_API_KEY` | Bearer token untuk autentikasi mock endpoints |

---

## Endpoints

### Health

| Method | Path | Auth | Keterangan |
|---|---|---|---|
| GET | `/api/v1/health` | — | Server health check |

**Response:**
```json
{
  "status": "ok",
  "timestamp": "2026-11-23T04:06:05.276Z",
  "uptime": 71.5
}
```

---

### Real Data (`/api/real`) — dari Supabase

Tidak perlu auth. Semua endpoint menerima query params berikut:

| Query Param | Default | Pilihan |
|---|---|---|
| `range` | `30d` | `7d`, `30d`, `90d`, `12m` |
| `site` | `football-analytics` | string site id |

#### GET `/api/real/v2/stats/users`

Statistik user: signup, active session, paying accounts, breakdown by user type & role, conversion funnel, retention cohorts.

**Response shape:**
```json
{
  "meta": { "generated_at": "...", "range": "7d", "site_id": "football-analytics", "currency": "eur" },
  "totals": {
    "accounts": 9,
    "active_sessions": 3,
    "paying_accounts": 0
  },
  "period": {
    "signups": { "value": 7, "previous": 2, "delta_pct": 250 },
    "active_accounts": { "value": 3, "previous": 0, "delta_pct": null }
  },
  "series": {
    "signups": [{ "date": "2026-11-16", "count": 1 }, ...]
  },
  "breakdowns": {
    "by_user_type": [{ "user_type": "admin", "count": 2, "pct": 22.2 }],
    "by_role": [{ "role_id": "free", "role_name": "Free", "count": 9 }],
    "conversion_funnel": [
      { "step": "Accounts", "count": 9 },
      { "step": "Started checkout", "count": 3 },
      { "step": "Paid at least once", "count": 0 },
      { "step": "Active subscription", "count": 0 }
    ],
    "retention": [{ "cohort": "2026-07", "signups": 4, "m1_pct": 25.0, "m2_pct": 0.0, "m3_pct": null }]
  }
}
```

---

#### GET `/api/real/v2/stats/revenue`

MRR, revenue per plan, order history, churn estimation.

**Response shape:**
```json
{
  "meta": { ... },
  "totals": {
    "mrr": 0,
    "active_subscriptions": 0,
    "cancelling_subscriptions": 0
  },
  "period": {
    "revenue": { "value": 0, "previous": 0, "delta_pct": null },
    "new_subscriptions": { "value": 0, "previous": 0, "delta_pct": null }
  },
  "series": {
    "revenue": [{ "date": "2026-11-16", "amount": 0 }, ...]
  },
  "breakdowns": {
    "by_plan": [{ "plan_id": "...", "plan_name": "...", "billing_interval": "month", "count": 0, "mrr": 0 }]
  }
}
```

---

#### GET `/api/real/v2/stats/content`

Statistik CMS: jumlah halaman, draft, arsip, media, revisi, redirects.

**Response shape:**
```json
{
  "meta": { ... },
  "totals": {
    "pages_published": 12,
    "pages_draft": 3,
    "pages_archived": 1,
    "media_files": 45,
    "redirects_enabled": 2
  },
  "period": {
    "edits": { "value": 8, "previous": 5, "delta_pct": 60 },
    "pages_created": { "value": 2, "previous": 1, "delta_pct": 100 }
  },
  "series": {
    "edits": [{ "date": "2026-11-16", "count": 1 }, ...]
  }
}
```

---

#### GET `/api/real/v2/stats/cms`

Feature usage dari billing (berapa kali fitur tertentu dipakai dalam periode), kredit terpakai, top features.

**Response shape:**
```json
{
  "meta": { ... },
  "totals": {
    "features_available": 5,
    "total_usage_cur": 120,
    "total_credits_cur": 240
  },
  "period": {
    "usage": { "value": 120, "previous": 90, "delta_pct": 33.3 }
  },
  "features": [
    {
      "key": "export_pdf",
      "name": "Export PDF",
      "kind": "metered",
      "unit": "page",
      "usage_cur": 50,
      "usage_prev": 30,
      "delta_pct": 66.7,
      "credits_cur": 100
    }
  ]
}
```

---

### Mock Data (`/api/mock`) — data buatan untuk dev/testing

**Perlu aktif:** `ALLOW_MOCK_SOURCES=true` di `.env`

**Auth:** Header `Authorization: Bearer <MOCK_API_KEY>`

---

#### Stats Mock (`/api/mock/v2/stats/*`)

Semua endpoint stats mock menerima query params yang sama dengan real, plus satu tambahan:

| Query Param | Nilai | Efek |
|---|---|---|
| `simulate` | `401` | Response 401 Unauthorized |
| `simulate` | `500` | Response 500 Internal Server Error |
| `simulate` | `rate_limit` | Response 429 Too Many Requests |
| `simulate` | `slow` | Delay 8 detik, lalu response normal |
| `simulate` | `timeout` | Drop koneksi setelah 40 detik |

| Method | Path | Keterangan |
|---|---|---|
| GET | `/api/mock/v2/stats/users` | Mock user stats |
| GET | `/api/mock/v2/stats/revenue` | Mock revenue stats |
| GET | `/api/mock/v2/stats/content` | Mock content stats |
| GET | `/api/mock/v2/stats/cms` | Mock CMS feature usage |

Response shape sama dengan `/api/real/*`.

**Contoh:**
```bash
# Normal
curl -H "Authorization: Bearer dev-mock-key" \
  "http://localhost:4000/api/mock/v2/stats/users?range=7d&site=all"

# Simulasi error 500
curl -H "Authorization: Bearer dev-mock-key" \
  "http://localhost:4000/api/mock/v2/stats/revenue?simulate=500"
```

---

#### Stripe Mock (`/api/mock/stripe/v1/*`)

Mock integrasi Stripe dengan response shape yang identik dengan [Stripe API](https://stripe.com/docs/api) (`2024-06-20`). Data di-generate dari timeline yang sama dengan stats mock, sehingga angka-angkanya konsisten.

- Amount dalam **EUR cents** (misal: `2900` = €29.00)
- Timestamp dalam **Unix seconds**
- `livemode: false` di semua response

**Endpoints:**

| Method | Path | Keterangan |
|---|---|---|
| GET | `/api/mock/stripe/v1/balance` | Saldo available & pending |
| GET | `/api/mock/stripe/v1/balance_transactions` | Riwayat transaksi (charge, payment, refund) |
| GET | `/api/mock/stripe/v1/charges` | Daftar charge |
| GET | `/api/mock/stripe/v1/charges/:id` | Detail satu charge |
| GET | `/api/mock/stripe/v1/customers` | Daftar customer |
| GET | `/api/mock/stripe/v1/customers/:id` | Detail satu customer |
| GET | `/api/mock/stripe/v1/subscriptions` | Daftar subscription |
| GET | `/api/mock/stripe/v1/invoices` | Daftar invoice |
| GET | `/api/mock/stripe/v1/invoices/:id` | Detail satu invoice |

**Query params (Stripe-compatible):**

| Param | Berlaku di | Keterangan |
|---|---|---|
| `created[gte]` | semua list | Filter tanggal mulai (Unix timestamp) |
| `created[lte]` | semua list | Filter tanggal akhir (Unix timestamp) |
| `limit` | semua list | Jumlah item per halaman, 1–100 (default: `10`) |
| `starting_after` | semua list | Cursor pagination — ID item terakhir di halaman sebelumnya |
| `ending_before` | semua list | Cursor pagination — ID item pertama di halaman berikutnya |
| `type` | `balance_transactions` | `charge` \| `payment` \| `refund` |
| `status` | `subscriptions` | `active` \| `trialing` \| `canceled` \| `all` (default: `active`) |
| `status` | `invoices` | `paid` \| `open` \| `draft` \| `void` |
| `customer` | `charges`, `subscriptions`, `invoices` | Filter by customer ID |

**Contoh — transaksi bulan November 2026:**
```bash
curl -H "Authorization: Bearer dev-mock-key" \
  "http://localhost:4000/api/mock/stripe/v1/balance_transactions?created[gte]=1793466000&created[lte]=1796057999&limit=10"
```

**Contoh — cursor pagination:**
```bash
# Halaman pertama
curl -H "Authorization: Bearer dev-mock-key" \
  "http://localhost:4000/api/mock/stripe/v1/charges?limit=10"

# Halaman berikutnya (ganti <last_id> dengan id item terakhir dari response sebelumnya)
curl -H "Authorization: Bearer dev-mock-key" \
  "http://localhost:4000/api/mock/stripe/v1/charges?limit=10&starting_after=<last_id>"
```

**Contoh response `balance_transactions`:**
```json
{
  "object": "list",
  "data": [
    {
      "id": "txn_cR2lgruRiZun6lurCbI1O9GT",
      "object": "balance_transaction",
      "amount": 2900,
      "available_on": 1795570056,
      "created": 1795397256,
      "currency": "eur",
      "description": "100 credits pack",
      "exchange_rate": null,
      "fee": 114,
      "fee_details": [{ "amount": 114, "currency": "eur", "description": "Stripe processing fees", "type": "stripe_fee" }],
      "net": 2786,
      "reporting_category": "charge",
      "source": "ch_cR2lgruRiZun6lurCbI1O9GT",
      "status": "pending",
      "type": "charge"
    }
  ],
  "has_more": true,
  "url": "/v1/balance_transactions"
}
```

---

## Deploy ke Vercel

1. Push repo ke GitHub
2. Import di [vercel.com](https://vercel.com) → New Project
3. Set environment variables di **Settings → Environment Variables**:
   - `NODE_ENV` = `production`
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `ALLOW_MOCK_SOURCES` = `true` (opsional)
   - `MOCK_API_KEY` (opsional, jika mock diaktifkan)
4. Deploy
