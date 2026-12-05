# Turn on instant notifications (about 10 minutes, ₹0, no card)

SARAH needs one small free "relay" so a phone can wake other family phones when SARAH is closed there.
It runs on Cloudflare's free plan (100,000 requests a day; a family uses a few hundred).

**What passes through it:** only "something new in family X, record Y". No message text, amounts or names. Each
phone reads the record itself, with its own sign-in.

## 1. Get the Firebase key (keep it private)
1. Open https://console.firebase.google.com → project **family-hub-1465f** → ⚙️ **Project settings** → **Service accounts**.
2. Click **Generate new private key** → **Generate key**. A `.json` file downloads.
3. Don't email it, upload it to GitHub, or share it in chat. You'll paste it into Cloudflare only.

## 2. Create the free relay
1. Sign up at https://dash.cloudflare.com/sign-up (free plan; no card needed).
2. Go to **Workers & Pages** → **Create** → **Create Worker** → name it `sarah-push` → **Deploy**.
3. Click **Edit code**. Delete everything there, paste the whole file `tools/push-worker/worker.js` from the repo, then click **Deploy**.
4. Go back to the Worker → **Settings** → **Variables and Secrets** → **Add**:
   - `PROJECT_ID`, type **Text**, value `family-hub-1465f`
   - `SERVICE_ACCOUNT`, type **Secret**, value: open the downloaded `.json` file and paste its whole content
   Click **Deploy**.
5. Copy the Worker address, e.g. `https://sarah-push.<your-name>.workers.dev`.
6. Optional check: open that address in a browser. You should see `{"ok":true,"service":"SARAH AI push relay"}`.

## 3. Send Claude the address
The address is not a secret. Claude puts it in the app (`PushConfig.RELAY_URL`) and in the web app, then publishes an update.
Don't send the `.json` key.

## If the key ever leaks
Firebase console → Service accounts → **Manage service account permissions** → delete that key, then repeat step 1 and replace `SERVICE_ACCOUNT` in Cloudflare.
