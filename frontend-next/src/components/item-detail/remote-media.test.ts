import { describe, expect, it } from 'vitest';
import { gateRemote, remoteMedia } from './remote-media';

const origin = 'http://app.test';

describe('remote media', () => {
  it('finds only embeds of another origin, in order, also through a reference', () => {
    const source = '![a](https://x.example/a.png)\n\n![own](/files/b.png) ![c][ref]\n\n[ref]: http://y.example:8080/c.mp4\n\n![same](http://app.test/d.png)';
    const found = remoteMedia(source, origin);
    expect(found.map((m) => [m.host, m.kind])).toEqual([
      ['x.example', 'image'],
      ['y.example:8080', 'video']
    ]);
  });

  it('keeps the page around the placeholder and restores one embed when it is loaded', () => {
    const source = 'Before ![a](https://x.example/a.png) and ![b](https://x.example/a.png) after';
    const found = remoteMedia(source, origin);
    expect(found.map((m) => m.key)).toEqual(['https://x.example/a.png#0', 'https://x.example/a.png#1']);
    expect(gateRemote(source, found, new Set())).toBe(
      'Before [Load image from x.example](#remote-media-0) and [Load image from x.example](#remote-media-1) after'
    );
    expect(gateRemote(source, found, new Set([found[1]!.key]))).toBe(
      'Before [Load image from x.example](#remote-media-0) and ![b](https://x.example/a.png) after'
    );
  });

  it('takes a link around an image as one placeholder, and ignores a fenced embed', () => {
    const source = '[![a](https://x.example/a.png)](https://z.example/)\n\n```\n![no](https://x.example/n.png)\n```';
    const found = remoteMedia(source, origin);
    expect(found).toHaveLength(1);
    expect(gateRemote(source, found, new Set())).toMatch(/^\[Load image from x\.example\]\(#remote-media-0\)\n\n```/);
  });
});
