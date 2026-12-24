# Tolki Swipe And Share

Build TOLKI light version, mobile dark theme, simple and fast. Use Lovable Cloud / Supabase.

Pages: Sign Up, Sign In, Home, Post, Profile.

Auth no email: Sign up Username, Display Name, Create Password. Sign in Username, Password. Internally use username@tolki.app fake email, never show it. After sign up go to Home.

Home: full-screen vertical videos, swipe up/down, autoplay loop, tap pause, mute, Like with count, Comment with count, @username, caption. Real videos first, then demo videos:
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4 @tolki.official Welcome to TOLKI #tolki
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4 @kampala.vibes Kampala vibes #uganda
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4 @speed.king Joyride mode #cars

Comments: Tap comment opens bottom sheet, see comments, write and post comment, like comment. Edit and delete my own comment.

Post: Upload video, preview, caption, Post button. Upload to storage bucket videos, save to videos table. After posting go to Profile.

Profile: avatar, display name, @username, bio, my videos grid, Log Out.

EVERYTHING EDITABLE:
Edit profile photo, display name, username (check unique), bio.
Edit my video caption, delete my video.
Edit and delete my comment.
Change password in Profile.
All edits save to Supabase and update everywhere immediately.

Bottom nav: Home, + Post, Profile only. Keep code small, no settings, no messages yet.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://tolki-swipe-and-share.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/d5449b1a-9723-40eb-bd2a-12f1a8e91e75).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
