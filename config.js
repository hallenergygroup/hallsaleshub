/* HallSalesHub v1.1 — settings the host (Anthony) can change by editing this file.
   Everything else is changed inside the app under ⚙ Settings (saved on each device).

   PASSCODE (light gate only — NOT real security; see README):
   - Leave passcodeHash empty and the app asks you to create a passcode on first open
     (that passcode is stored as a hash on that one device).
   - To use ONE passcode on every device (and as a recovery code if a device passcode
     is forgotten): open the app → ⚙ Settings → Security → "Show hash for config.js",
     paste that value between the quotes below, and re-upload this file.            */
window.HALL_CONFIG = {
  passcodeHash: '',
  routingUrl: 'https://router.project-osrm.org',   // any OSRM-compatible server
  companyName: 'Hall Home Roofing',                // name printed on proposals (editable in Settings)
  phone: '872-216-2246'                            // the only phone number used anywhere
};
