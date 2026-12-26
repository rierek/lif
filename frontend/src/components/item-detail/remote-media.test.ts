import { describe, expect, it } from 'vitest';
import { remoteHost } from './remote-media';

const origin = 'http://app.test';

describe('remoteHost', () => {
  it('names the host of an address of another origin', () => {
    expect(remoteHost('https://x.example/a.png', origin)).toBe('x.example');
    expect(remoteHost('http://app.test:8080/a.png', origin)).toBe('app.test:8080');
    expect(remoteHost('https://app.test/a.png', origin)).toBe('app.test');
  });

  it('is null for the app itself and for an address the media view loads nothing from', () => {
    expect(remoteHost('/files/b.png', origin)).toBeNull();
    expect(remoteHost('http://app.test/d.png', origin)).toBeNull();
    expect(remoteHost('data:image/png;base64,AAAA', origin)).toBeNull();
    expect(remoteHost('//x.example/a.png', origin)).toBeNull();
    expect(remoteHost('http://[', origin)).toBeNull();
  });
});
