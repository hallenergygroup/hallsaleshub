# HallSalesHub

Door-knocking hub for Hall Home Solutions, plus a manager week synopsis.

## Week synopsis

Open **Week** in the top bar, or **Week synopsis** under Today, or go directly to `manager.html` on the same address as the hub.

The page uses the same passcode as the rest of the hub. Every manager who can unlock the hub can open it. There is no separate login and no single-user allow list.

The reporting week is Monday through Sunday, America/Chicago, through today. Each visit re-reads the knock book saved in that browser (`hallsaleshub-v1`, `hallsaleshub-knocklog-v1`, and the daily knock goal). The page does not keep a saved copy of the totals.

Figures shown, matching the hub scoreboard:

- Doors knocked today, and the total for this Monday–Sunday week
- Daily knock goal
- Appointments, sold, and the appointment-or-sold rate on worked doors
- Status counts (No Answer, Not Interested, Follow-Up, Appointment Set, Sold, Do Not Knock, and New when the lead index is present)
- Follow-ups that are due or overdue

Left off, because the hub does not record them: revenue, commission, dollar value of sold jobs, and a combined total across phones. Each phone keeps its own knock book.

## Run it

From this folder:

```bash
python -m http.server 8080
```

Open `http://localhost:8080/`. Lead files are not in this public repo (they contain owner names and addresses). On a private host, place them in `data/` as `leads-<area>.json`. The week synopsis does not need those files.

Check the week math with:

```bash
node tools/test_kpi.js
```

Phone used in the hub: **872-216-2246**.
