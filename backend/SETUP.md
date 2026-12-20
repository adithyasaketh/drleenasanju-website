# Bookings setup: confirmation page and Google Sheet log

Do this once.

## 1. Show "Your booking is confirmed" on the website

In Cal ID, do this for **each** event (Strategy & Mentorship, and Grand Test Analysis):

1. Open the event and go to **Advanced**.
2. Turn on **Redirect on booking** (also called "Redirect to a custom URL after a successful booking").
3. Set the URL to: `https://drleenasanju.in/?booking=confirmed`
4. Leave **Forward parameters** on. This lets the popup greet the student by first name.
5. Click **Save**.

After paying, the student lands back on the website and sees a popup:
**"Your booking is confirmed! You can check the details and timings of your session in your email. Please join 5 minutes before your scheduled time. See you in the class!"**

## 2. Log every booking in a Google Sheet

### a) Create the sheet and script (about 5 minutes)

1. Open https://sheets.new and name the sheet **Leena Mentorship Bookings**.
2. In the menu, go to **Extensions → Apps Script**.
3. Delete everything in the editor. Paste the full contents of [`google-apps-script.gs`](google-apps-script.gs) (on GitHub, click **Raw** and copy all of it), then click **Save** 💾.
4. In the function drop-down at the top, select **setup** and click **Run**.
   - When Google asks for permission, click **Review permissions**, choose your account, then **Advanced → Go to (project) → Allow**.
   - Open **Execution log** and copy the **webhook key** it prints. Keep it private.
   - Your sheet now has two tabs: **Bookings** and **Summary**.
5. Click **Deploy → New deployment**, click the ⚙️ icon and choose **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).

### b) Connect Cal ID to the sheet

In Cal ID, go to **Settings → Developer → Webhooks → New**:

- **Subscriber URL:** `<Web app URL>?key=<webhook key>`
  Example: `https://script.google.com/macros/s/AKfy.../exec?key=3f9a...`
- **Triggers:** Booking Created, Booking Paid, Booking Payment Initiated, Booking Rescheduled, Booking Cancelled.
- **Secret:** leave it empty. The key in the URL protects it.
- **Payload template:** leave it at the default.
- Save. Cal ID may show the "Ping test" as failed or redirected. That's normal for Google Apps Script.

## What the sheet shows

**Bookings tab** (one row per booking, updated automatically):
Booking ID · Status (Confirmed / Cancelled / Rescheduled / Awaiting payment) · Payment (Paid / Pending / Free) · Session · Session date and time (IST) · Name · Email · Phone · Amount (₹) · Meet link · Booked on · Last updated · Notes (cancel reason, reschedules)

**Summary tab** (calculates itself):
Total bookings · Confirmed · Cancelled · Paid · Revenue · Upcoming sessions · Booked this month · Count per session

## Test it

Make one real booking. You should see:

1. The confirmation popup on the website.
2. A new row in **Bookings** with Status = Confirmed and Payment = Paid.
3. Updated numbers in **Summary**.

Changing the script later: go to **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. The URL stays the same.
