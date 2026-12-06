import 'express-session';

declare module 'express-session' {
  interface SessionData {
    loginID?: string;
  }
}
