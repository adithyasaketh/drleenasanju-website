# Setup guide: Bookings, Resources, Testimonials & Feedback

Do this once. Everything runs through the same Google Sheet (`Leena Mentorship Bookings`) and Apps Script deployment.

## 1. Update the Google Apps Script (2 minutes)

1. Open your Google Sheet and go to **Extensions → Apps Script**.
2. Delete everything in the editor, paste the full contents of [`google-apps-script.gs`](google-apps-script.gs) (on GitHub, click **Raw** and copy all of it), and click **Save** 💾.
3. In the function drop-down at the top, select **setup** and click **Run**.
   - Approve permissions if Google asks.
   - Your sheet keeps:
     - **Bookings** and **Summary** tabs (bookings log + totals)
     - **Resources** tab (`gid=46787066`) — default columns added only if empty
     - **Feedback** tab (`gid=1702505915`) — default columns added only if empty
     - **Testimonials** tab (`gid=1152694935`) — default `Name` / `Feedback` columns added only if empty
   - Open **Execution log** if you need to copy your **webhook key** again.
4. Click **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**.
   - Keep **Execute as:** `Me`
   - Keep **Who has access:** `Anyone`
   - Your `/exec` Web app URL (`...HvBN2LN/exec`) stays the same!

> **Verify:** Open your `/exec` URL (without `?key=`) in a browser. It should say:
> `Dr. Leena Sanju backend v2 (bookings, resources, feedback & testimonials) is running.`
> And `?action=testimonials` returns your rows from tab `gid=1152694935` as JSON.

## 2. Manage Study Resources (`/resources`)

Resources have their own shareable page: **`https://drleenasanju.in/resources`**.

Edit the **Resources** tab (`gid=46787066`) in your Google Sheet. Recommended columns:

| Title | Category | Description | Link | Show |
| --- | --- | --- | --- | --- |
| High-Yield Revision Tracker | Revision | Weekly tracker I used to finish 3 revisions. | https://drive.google.com/... | Yes |
| GT Mistake Log Template | GT Analysis | Copy this sheet to review every Grand Test. | https://docs.google.com/... | Yes |

- **Updates automatically:** Any change appears on `https://drleenasanju.in/resources` within about 1 minute.
- **Hide a row temporarily:** Set **Show** to `No`.
- **Category filter pills:** Appear automatically when you have 2 or more categories.
- **Clickable links in cells:** Paste a direct Google Drive URL (if a link copied from Instagram sneaks in, the website automatically unwraps it).

## 3. Student Testimonials on the Home Page

Testimonials on **`https://drleenasanju.in/#reviews`** pull automatically from your dedicated **Testimonials** tab (`gid=1152694935`):

| Name | Feedback |
| --- | --- |
| Dr. Priya Sharma | Clear revision plan and realistic timetable! |

- Works with just **`Name`** and **`Feedback`** columns (even without a header row — column A = Name, column B = Feedback).
- Optional extra columns (`Rating`, `Session`, `Show`) are supported automatically if you ever add them.
- Updates appear on the website within about 1 minute.

## 4. Feedback Form Workflow in Cal ID

1. In Cal ID, click **Workflows** in the left sidebar → **+ Add Custom**.
2. **Name:** `Session Feedback Email`
3. **Event types:** Tick both **Strategy & Mentorship Session** and **Grand Test Analysis Session**.
4. **Trigger:** `After event ends` → set to `5 minutes`.
5. **Action:** `Send email to attendee`.
6. Use the feedback link:
   ```
   https://drleenasanju.in/feedback?email={ATTENDEE_EMAIL}&name={ATTENDEE_FIRST_NAME}
   ```
7. Click **Save**.

Submissions from `/feedback` are saved privately into the **Feedback** tab (`gid=1702505915`).

### Contact & Support form
The form on the home page (`/#contact`) saves into a **Support** tab (created automatically when you run `setup`). Columns: Submitted on, Name, Email, Phone, Topic, Priority, Session, Concern, Status. Review it regularly and follow up within a few days. Update the `Status` column as you go.

> After pasting the new code, run **setup** once, then **Deploy → Manage deployments → Edit → New version → Deploy**.

## 5. Cal ID Settings (Refund Policy, Redirect & Webhook)

### Refund policy (matches `/policy`)
The website, booking-confirmed popup, and `/policy` page clearly state that **booking amounts are non-refundable if cancelled (reschedule only)**. Match that inside Cal ID:
- Open **each** event → **Apps → Razorpay** → set **Refund Policy** to **Never**.
- Keep **Disable cancelling and rescheduling** turned **OFF** under **Advanced** so students can reschedule from their confirmation email.
- Set the **Minimum booking notice** for rescheduling to **12 hours** if your plan offers it (the policy says 12 hours).

### Redirect after booking
For **each** event (**Event → Advanced → Redirect on booking**):
- URL: `https://drleenasanju.in/?booking=confirmed`
- Keep **Forward parameters** turned **ON**.

### Webhook for Bookings log
In Cal ID (**Settings → Developer → Webhooks → New**):
- **Subscriber URL:** `https://script.google.com/macros/s/AKfycbwBaF3r4wSYN0294HoWVHMbIoMyEWEsN2Q3zW6ATWOX3EyneWSD9tyvFW5utHvBN2LN/exec?key=<webhook key>`
- **Triggers:** Booking Created, Booking Paid, Booking Payment Initiated, Booking Rescheduled, Booking Cancelled.
- **Secret:** leave empty.
- Note: Cal ID's "Ping test" showing status `302` is normal for Google Apps Script.


## 6. Monitoring & alerts (new)
After pasting the new code: run **`setup`**, then run **`installTriggers`** once (approve the email permission), then deploy a **New version**.

What you get:
- **Logs tab:** every webhook/form error is written here (kept to the latest ~3000 rows).
- **Instant emails** (to the account that owns the script, or set a Script Property `ALERT_EMAIL`):
  - webhook rejected (wrong/missing key), webhook processing failed, or a feedback/support message could not be saved;
  - every new **feedback** and **support** message.
- **Daily health check (~9 AM IST):** emails you if the Bookings header changed, duplicate booking IDs appear, there were errors, or **no Cal ID webhook arrived for 4+ days** (this is how a paused webhook shows up). It also sends a short daily summary when there was activity.
- **Uptime monitor (free):** create an UptimeRobot "Keyword" monitor on `<your /exec URL>?action=health`, keyword `"ok":true`, every 5 minutes. It alerts you if the backend itself is down.
