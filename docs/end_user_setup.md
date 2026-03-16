# DeskPilot End-User Setup

This is the setup flow for a normal person who already has the DeskPilot phone app and desktop app.

## What DeskPilot needs

Before you begin, make sure:

- the desktop app is installed on your computer
- the phone app is installed on your iPhone or Android phone
- the computer has Codex installed and available as the `codex` command
- both devices have internet access

## 1. Set up the desktop app

1. Open `DeskPilot` on the computer.
2. Create an account or sign in with your DeskPilot email and password.
3. Wait for the desktop app to finish loading.
4. In the `Setup checklist` on the desktop app, confirm:
   - the desktop account is signed in
   - the Codex command is available
   - at least one workspace is saved
5. Open `Workspaces`.
6. Add the folders you want DeskPilot to work inside.
7. Choose your local security defaults:
   - `Prompt when a task leaves saved workspaces` is the safest default
   - `Prompt before destructive or deploy actions` is recommended
8. Leave `Auto-start on login` enabled if you want the computer to stay available after restarts.

## 2. Set up the phone app

1. Open `DeskPilot` on the phone.
2. Create an account or sign in with the same email and password you used on the desktop.
3. Allow notifications if you want task updates on the phone.
4. If the app asks for biometric unlock, turn it on if you want extra device security.

## 3. Let the phone and desktop connect

1. Keep both apps open for a moment after signing in.
2. The phone should automatically discover the desktop because both apps use the same DeskPilot account.
3. On the desktop app, open `Pairing` if you want to confirm that the phone is visible.
4. On the phone app, the current desktop should appear automatically in the main app.

You do not need to scan a QR code for normal same-account setup anymore.

## 4. Send the first prompt

1. On the phone, open `Home`.
2. Type a prompt like `Open my project folder and summarize the latest changes`.
3. Tap `Send prompt`.
4. Watch the run update in the mobile app.
5. If the task needs approval, approve it from the phone or from the desktop app.

## 5. Continue work across devices

After the first prompt works, you can:

- reply to a run from the phone
- open the linked Codex thread
- open a terminal attached to the same thread
- start a live desktop preview
- launch emulators
- control Android emulator sessions from the phone

## 6. Optional settings

On the desktop:

- enable or disable auto-start
- change workspace rules
- change dangerous-action approval behavior
- review pending approvals

On the phone:

- enable notifications
- enable biometric lock
- clear old threads from the DeskPilot inbox

## Troubleshooting

### The phone does not see the desktop

Check these first:

- both apps are signed into the same DeskPilot account
- the desktop app is still open
- the computer has internet access
- the desktop app still shows as online

### Prompt media uploads do not work

DeskPilot needs Firebase Storage enabled in the project before prompt attachments can upload successfully.

### iPhone push notifications do not work

The DeskPilot Firebase project needs valid APNs credentials before iPhone push will work on physical devices.

### Tasks stay in approval mode

That means the desktop security policy is doing its job. Approve the task from:

- the phone app
- or the desktop app `Approvals` screen
