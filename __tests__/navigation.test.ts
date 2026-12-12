import {describe, expect, it} from '@jest/globals';
import {
  initialNavigationState,
  navigationTransition,
  type NavigationState,
} from '../src/services/navigation';
import type {Screen} from '../src/types';

const detail: Screen = {
  name: 'detail',
  bookId: 'book',
  backScreen: {name: 'library'},
};
const reader: Screen = {
  name: 'reader',
  bookId: 'book',
  chapterId: 'chapter-1',
  backScreen: detail,
};
const contents: Screen = {name: 'contents', bookId: 'book', backScreen: reader};
function visit(...screens: Screen[]) {
  return screens.reduce(
    (state, screen) => navigationTransition(state, {type: 'push', screen}),
    initialNavigationState,
  );
}
const back = (state: NavigationState, fallback?: Screen) =>
  navigationTransition(state, {type: 'back', fallback});

describe('reading navigation', () => {
  it('returns directly to book details after selecting another chapter', () => {
    let state = visit({name: 'library'}, {...detail, initialChapterId: '7'}, reader, contents, {
      name: 'reader',
      bookId: 'book',
      chapterId: '43',
      backScreen: contents,
    });
    state = back(state, {name: 'detail', bookId: 'book'});
    expect(state.screen).toEqual({...detail, initialChapterId: '43'});
    expect(back(state).screen).toEqual({name: 'library'});
  });
  it('does not add chapter-next/previous/auto-advance operations to the page history', () => {
    let state = visit(detail, reader, contents, {
      name: 'reader',
      bookId: 'book',
      chapterId: '43',
      backScreen: contents,
    });
    const history = state.history;
    for (let chapter = 3; chapter <= 100; chapter++) {
      state = navigationTransition(state, {
        type: 'replace',
        screen: {
          name: 'reader',
          bookId: 'book',
          chapterId: `chapter-${chapter}`,
        },
      });
    }
    expect(state.history).toBe(history);
    expect(state.screen).toMatchObject({
      chapterId: 'chapter-100',
      backScreen: detail,
    });
    expect(back(state).screen).toMatchObject(detail);
  });
  it('canceling a chapter list returns to the reader that opened it', () => {
    expect(back(visit(detail, reader, contents)).screen).toEqual(reader);
  });
  it('opens details on Back even when reading started directly from the library', () => {
    const state = visit({name: 'library'}, {...reader, chapterId: '7'}, contents, {
      name: 'reader',
      bookId: 'book',
      chapterId: '45',
    });
    expect(state.screen).toMatchObject({chapterId: '45'});
    expect(back(state).screen).toEqual({name: 'detail', bookId: 'book', initialChapterId: '45'});
    expect(back(back(state)).screen).toEqual({name: 'library'});
  });
  it('repeated selection and back do not build a loop of stale reader screens', () => {
    let state = visit(detail, reader);
    for (let chapter = 2; chapter <= 20; chapter++) {
      const before = state.history.length;
      state = navigationTransition(state, {type: 'push', screen: contents});
      state = navigationTransition(state, {
        type: 'push',
        screen: {
          name: 'reader',
          bookId: 'book',
          chapterId: `chapter-${chapter}`,
          backScreen: contents,
        },
      });
      expect(back(state).screen).toMatchObject(detail);
      expect(state.history).toHaveLength(before);
    }
    expect(back(state).screen).toMatchObject(detail);
  });
  it('a chapter opened from book details goes back to the same details page', () => {
    const state = visit({name: 'search'}, detail, {
      name: 'reader',
      bookId: 'book',
      chapterId: 'chapter-50',
      backScreen: detail,
    });
    expect(back(state).screen).toMatchObject(detail);
    expect(back(back(state)).screen.name).toBe('search');
  });
  it('comments and book info opened inside reading go back to the current chapter', () => {
    const comments = visit(detail, reader, {
      name: 'comments',
      bookId: 'book',
      chapterId: 'chapter-1',
    });
    expect(back(comments, {name: 'profile'}).screen).toEqual(reader);
    const info = visit(detail, reader, {
      name: 'detail',
      bookId: 'book',
      backScreen: reader,
      initialChapterId: 'chapter-1',
    });
    expect(back(info).screen).toEqual(reader);
  });
});

describe('reading and listening', () => {
  it('returns from a newly selected listening chapter to that chapter in reading mode', () => {
    let state = visit({name: 'library'}, detail, reader, {
      name: 'tts',
      bookId: 'book',
      chapterId: 'chapter-1',
      backScreen: reader,
    });
    state = navigationTransition(state, {
      type: 'replace',
      screen: {
        name: 'tts',
        bookId: 'book',
        chapterId: 'chapter-7',
        startPlaying: true,
      },
    });
    state = navigationTransition(state, {
      type: 'returnToReader',
      reader: {
        name: 'reader',
        bookId: 'book',
        chapterId: 'chapter-7',
        startScrollPercent: 0.42,
      },
    });
    expect(state.screen).toEqual({
      ...reader,
      chapterId: 'chapter-7',
      startScrollPercent: 0.42,
    });
    expect(back(state).screen).toMatchObject(detail);
  });
  it('repeated switching between reading and listening preserves the reader return destination', () => {
    let state = visit(detail, reader);
    const length = state.history.length;
    for (let chapter = 1; chapter <= 15; chapter++) {
      state = navigationTransition(state, {
        type: 'push',
        screen: {name: 'tts', bookId: 'book', chapterId: `chapter-${chapter}`},
      });
      state = navigationTransition(state, {
        type: 'returnToReader',
        reader: {
          name: 'reader',
          bookId: 'book',
          chapterId: `chapter-${chapter}`,
          startScrollPercent: 0.3,
        },
      });
      expect(state.history).toHaveLength(length);
      expect(state.screen).toMatchObject({backScreen: detail});
    }
    expect(back(state).screen).toMatchObject(detail);
  });
  it('listening entered directly can open reading without dropping the source page', () => {
    let state = visit(detail, {
      name: 'tts',
      bookId: 'book',
      chapterId: 'chapter-9',
      backScreen: detail,
    });
    state = navigationTransition(state, {
      type: 'returnToReader',
      reader: {name: 'reader', bookId: 'book', chapterId: 'chapter-9'},
    });
    expect(state.screen).toMatchObject({
      name: 'reader',
      chapterId: 'chapter-9',
      backScreen: detail,
    });
    expect(back(state).screen).toMatchObject(detail);
  });
});

describe('general back behavior', () => {
  it('does not restore an old listening transfer position after the user has read further', () => {
    const transferred: Screen = {...reader, startScrollPercent: 0.55};
    const state = visit(detail, transferred, {
      name: 'comments',
      bookId: 'book',
      chapterId: 'chapter-1',
    });
    const restored = back(state).screen;
    expect(restored).toMatchObject({
      name: 'reader',
      chapterId: 'chapter-1',
      backScreen: detail,
    });
    expect('startScrollPercent' in restored).toBe(false);
  });
  it('uses one pop operation even when a screen has an outdated fallback', () => {
    expect(
      back(visit({name: 'search'}, {name: 'bookList'}), {name: 'explore'})
        .screen,
    ).toEqual({name: 'search'});
    expect(
      back(visit({name: 'profile'}, {name: 'settings'}), {name: 'explore'})
        .screen,
    ).toEqual({name: 'profile'});
  });
  it('updates route parameters without adding a duplicate current page', () => {
    const state = visit(detail, reader);
    const updated = navigationTransition(state, {
      type: 'push',
      screen: {...reader, startScrollPercent: 0.8},
    });
    expect(updated.history).toEqual(state.history);
    expect(updated.screen).toMatchObject({startScrollPercent: 0.8});
  });
  it('switching root tabs does not leave old chapter screens below the new tab', () => {
    let state = visit(detail, reader, {name: 'ranking'});
    expect(back(state).screen).toEqual({name: 'explore'});
    state = navigationTransition(state, {
      type: 'push',
      screen: {name: 'explore'},
    });
    expect(state.history).toHaveLength(0);
  });
  it('honors a return destination when no history is available', () => {
    const direct: NavigationState = {screen: reader, history: []};
    expect(back(direct, detail).screen).toMatchObject(detail);
    expect(back(initialNavigationState)).toBe(initialNavigationState);
  });
});
