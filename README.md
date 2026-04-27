# StudySync Public Final

This is a public Firebase website version with:

- Public signup
- Login
- Student dashboard
- Mentor dashboard
- Faculty dashboard
- Admin approval dashboard
- Role approval system
- Firebase Auth
- Firestore database
- Working focus timer
- Own dashboard for every student

## Admin account

Create this user in Firebase Authentication:

Email: admin@studysync.com
Password: 123456

Then login with this email. The app will automatically create an admin profile if it does not exist.

## Run locally

npm install
npm run dev

## Build

npm run build

## Collections used

- users
- tasks
- checkins
- requests

## Recommended Firestore test rules while building

Use test mode only during development. For production, add strict security rules.
