import { expect, it } from 'vitest';
import { DEFAULT_SOCIAL, formatSocialPost, platform, SOCIAL_PLATFORMS, socialText } from './social';

it.each(platform.options)('%s stays in its app caption budget and preserves fixed tags', (name) => {
  const settings = {
    ...DEFAULT_SOCIAL,
    enabled: true,
    platforms: [name],
    length: 'long' as const,
    hashtagCount: 3,
    fixedHashtags: ['#CityTrees'],
  };
  const post = formatSocialPost(
    {
      platform: name,
      title: 'A'.repeat(180),
      body: '🌳 City shade and pavement. '.repeat(270),
      hashtags: ['#citytrees', '#shade', '#pavement'],
      claims: [],
    },
    settings,
  );
  expect([...socialText({ ...post, issues: [] })].length).toBeLessThanOrEqual(
    SOCIAL_PLATFORMS[name].caption,
  );
  expect(post.title.length).toBeLessThanOrEqual(100);
  expect(post.body).not.toContain('🌳');
  expect(post.hashtags).toEqual(['#CityTrees', '#shade', '#pavement']);
});
