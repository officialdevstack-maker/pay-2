import { describe, expect, it } from 'vitest';
import { profilePictureUrl } from './profile-picture';

describe('profilePictureUrl', () => {
  it('accepts HTTPS profile picture URLs', () => {
    expect(profilePictureUrl('https://accounts.example/avatar.png')).toBe(
      'https://accounts.example/avatar.png',
    );
  });

  it('rejects invalid and non-HTTPS profile picture URLs', () => {
    expect(profilePictureUrl('http://accounts.example/avatar.png')).toBeUndefined();
    expect(profilePictureUrl('javascript:alert(1)')).toBeUndefined();
    expect(profilePictureUrl('not a URL')).toBeUndefined();
    expect(profilePictureUrl(null)).toBeUndefined();
  });

  it('rejects embedded URL credentials', () => {
    expect(profilePictureUrl('https://user:password@accounts.example/avatar.png')).toBeUndefined();
  });
});
