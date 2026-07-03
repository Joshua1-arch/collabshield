# CollabShield Lite — Next.js Walkthrough

CollabShield Lite is a pay-per-call AI code spec verification service designed for the OKX.AI marketplace. It is fully built on Next.js, encapsulating both the interactive audit dashboard and the A2MCP payment challenge API on a single port.

---

## 🛠️ Project Architecture

- **`app/page.tsx`**: Main client dashboard with simulated wallet connection, EIP-3009 transaction signer, score indicator, requirements list, and payout dispatcher.
- **`app/globals.css`**: Design tokens, glassmorphism utilities, scrollbars, and cyber-glow buttons.
- **`app/api/verify/`**:
  - `route.ts`: App Router request routing and CORS handler.
  - `payment.ts`: A2MCP intent parsing, challenge generator, and auth credentials verification.
  - `github.ts`: Raw diff retriever with fallback bypass for direct git text inputs.
  - `llm.ts`: Gemini/OpenAI evaluation engine with rule-based demo fallback.

---

## 🚀 Running the App

### 1. Configure Keys
Add your Gemini or OpenAI API keys inside the `.env` file at the root of the project. The app is set up to automatically check and use `GOOGLE_API_KEY` as a fallback for Gemini:
```env
GOOGLE_API_KEY=your_key_here
# or
GEMINI_API_KEY=your_key_here
```
*(If no API keys are provided, the system automatically falls back to a deterministic rule-based audit engine for mock testing).*


### 2. Launch Dev Server
Start Next.js on port `3000`:
```bash
npm run dev
```

---

## 🧪 Testing the A2MCP Flow

You can verify the challenge-response sequence using our PowerShell validation script:

```powershell
$body = '{"taskSpec": "# Spec\n- Create a follow button\n- Make a profile endpoint", "prUrl": "diff --git a/src/App.tsx b/src/App.tsx\n--- a/src/App.tsx\n+++ b/src/App.tsx\n@@ -1,5 +1,10 @@\n+export function FollowButton() {\n+  return <button>Follow</button>;\n+}"}'

try {
  # 1. First call (Unpaid -> returns 402 challenge)
  $res = Invoke-WebRequest -Uri "http://localhost:3000/api/verify" -Method Post -Body $body -ContentType "application/json" -ErrorAction Stop
} catch {
  $e = $_.Exception.Response
  $bodyStr = (New-Object System.IO.StreamReader($e.GetResponseStream())).ReadToEnd()
  $json = ConvertFrom-Json $bodyStr
  $challengeId = $json.challengeId
  Write-Host "Challenge Received:" $challengeId
  
  # 2. Compile EIP-3009 mock charge credential
  $paymentPayload = @{
    challengeId = $challengeId
    payer = "0xf1779f61c8f4e0ddbd942f29963aeec01840b111"
    signature = "0xmocksignature"
    txHash = "0xmocktxhash"
  }
  
  # Base64url encode credential
  $jsonBytes = [System.Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $paymentPayload -Compress))
  $base64 = [System.Convert]::ToBase64String($jsonBytes)
  $base64url = $base64.Replace('+', '-').Replace('/', '_').Replace('=', '')
  
  # 3. Replay with authorization header (returns 200 OK audit report)
  Write-Host "Replaying request with Authorization header..."
  $headers = @{ "Authorization" = "Payment $base64url" }
  $res2 = Invoke-WebRequest -Uri "http://localhost:3000/api/verify" -Method Post -Body $body -ContentType "application/json" -Headers $headers
  Write-Host "Audit Report:" $res2.Content
}
```
