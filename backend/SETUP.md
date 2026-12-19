# Bookings setup: Cal ID → website popup + Google Sheet + "My bookings"

Do these once. Use **Dr. Leena's Google account**, the same one connected to Cal ID. The 6-digit codes for "My bookings" are emailed from this account.

## 1. Create the Google Sheet and backend (about 5 minutes)

1. Open https://sheets.new and name the sheet **Leena Mentorship Bookings**.
2. In the menu, go to **Extensions → Apps Script**.
3. Delete everything in the editor. Paste the full contents of [`google-apps-script.gs`](google-apps-script.gs) (on GitHub, click **Raw** and copy all of it), then click **Save** 💾.
4. In the function drop-down at the top, select **setup** and click **Run**.
   - When Google asks for permission, click **Review permissions**, choose the account, then **Advanced → Go to (project) → Allow**. The script needs this so it can write to the sheet and send code emails.
   - Open **Execution log** and copy the **webhook key** it prints. Keep it private.
5. Click **Deploy → New deployment**, click the ⚙️ icon and choose **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).
6. Send the **Web app URL** (not the key) so it can be added to the website. Or paste it yourself into `BACKEND_URL` in `index.html`.

## 2. Add the webhook in Cal ID

Go to **Settings → Developer → Webhooks → New**:

- **Subscriber URL:** `<Web app URL>?key=<webhook key>`
  Example: `https://script.google.com/macros/s/AKfy.../exec?key=3f9a...`
- **Triggers:** Booking Created, Booking Paid, Booking Payment Initiated, Booking Rescheduled, Booking Cancelled. Booking Rejected and Booking Requested are optional.
- **Secret:** leave it empty. The key in the URL does this job, because Apps Script can't read signature headers.
- **Payload template:** leave it at the default.
- Save. Cal ID may show the "Ping test" as failed or redirected. That's normal for Google Apps Script.

## 3. Turn on the redirect for both events in Cal ID

For **each** event (Strategy & Mentorship, and Grand Test Analysis):

1. Open the event and go to **Advanced**.
2. Turn on **Redirect on booking** (also called "Redirect to a custom URL after a successful booking").
3. Set the URL to `https://drleenasanju.in/`. Until the domain is connected, use your `https://<project>.pages.dev/` address instead.
4. Keep **Forward parameters** turned **ON**. The popup needs these to show the date and time.
5. Click **Save**.

## 4. Test it

Make one real booking, paying the small amount, then check each of these:

- After payment you return to the website and see **Booking confirmed!** with the date, the time and "Please join 5 minutes before…".
- A row appears in the **Bookings** sheet with Status = Confirmed and Payment = Paid.
- **My bookings** shows the booking. On another device, type the booking email; a code arrives by email, and the booking shows up.

## Notes

- **What the sheet stores:** Booking ID, Status, Payment, Session, Date and time (IST), Name, Email, Phone, Meet link, Amount, Notes such as cancel reasons and reschedules, plus when each row was created and last updated.
- **Changing the script later:** go to **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. The URL stays the same.
- **Email limit:** free Google accounts can send about 100 emails a day, and the script caps codes at 80 a day.
