import { hashPassword, verifyPassword } from '../../utils/password.js';
import type { UsersRepository } from '../users/users.repository.js';

// Precomputed dummy hash to equalize timing when user does not exist
let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword('dummy-constant-time-password-value');
  }
  return dummyHashPromise;
}

export class AuthService {
  constructor(private readonly usersRepo: UsersRepository) {}

  async verifyCredentials(loginId: string, password: string): Promise<string | null> {
    const user = await this.usersRepo.findByLoginId(loginId);
    const hashToCheck = user ? user.password : await getDummyHash();
    const isMatch = await verifyPassword(password, hashToCheck);
    if (!user || !isMatch) {
      return null;
    }
    return user.login_id;
  }
}
