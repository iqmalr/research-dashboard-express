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

Semua endpoint mock menerima query params yang sama dengan real, plus satu tambahan:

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
