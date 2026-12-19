import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from 'cheerio';
import { renderToStaticMarkup } from 'react-dom/server';
import { FirekeeperPodcast, FirekeeperPodcastPlayer } from '../src/components/FirekeeperPodcast';

const id = '65AeUfimOC98HYB5fmuEbk';
for (const isLight of [false, true]) {
  const $ = load(renderToStaticMarkup(<FirekeeperPodcast isLight={isLight} />));
  assert.equal($('#firekeeper-podcast').length, 1);
  assert.equal($('iframe').length, 0, 'Nothing embedded before a visitor opens the player');
  assert.equal($('button').attr('aria-expanded'), 'false');
  assert.equal($('a').attr('href'), `https://open.spotify.com/show/${id}`);
  assert.match($('a').attr('rel') || '', /noreferrer/);
}
const $ = load(renderToStaticMarkup(<FirekeeperPodcastPlayer />));
assert.equal($('iframe').attr('src'), `https://open.spotify.com/embed/show/${id}`);
assert.match($('iframe').attr('title') || '', /FIREKEEPER THEORY/);
assert.match($('iframe').attr('allow') || '', /encrypted-media/);
const publication = readFileSync(new URL('../src/components/FirekeeperPublicationPage.tsx', import.meta.url), 'utf8');
assert.match(publication, /if \(!selectedBook\)[\s\S]*?<FirekeeperPodcast isLight=\{isLight\}/);
console.log('Publication Spotify embed: user-initiated, correct show and fallback, no pasted tracking parameters or autoplay trigger.');
