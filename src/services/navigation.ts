import type {Screen} from '../types';

export type ReaderRoute = Extract<Screen, {name: 'reader'}>;
export type NavigationState = {screen: Screen; history: Screen[]};
export type NavigationAction =
  | {type: 'push' | 'replace'; screen: Screen}
  | {type: 'back'; fallback?: Screen}
  | {type: 'returnToReader'; reader: ReaderRoute};

export const initialNavigationState: NavigationState = {
  screen: {name: 'explore'},
  history: [],
};
const rootTabs = new Set(['explore', 'library', 'ranking', 'profile']);

function rememberScreen(screen: Screen): Screen {
  const remembered = {...screen};
  // Transfer positions/autoplay apply once, not every time a page is restored.
  if ('startScrollPercent' in remembered) {
    delete remembered.startScrollPercent;
  }
  if ('startTextOffset' in remembered) {
    delete remembered.startTextOffset;
  }
  if ('startPlaying' in remembered) {
    delete remembered.startPlaying;
  }
  return remembered;
}

// Return targets and playback/scroll positions are state, not route identity.
export function screenKey(screen: Screen) {
  return JSON.stringify([
    screen.name === 'ttsBg' ? 'tts' : screen.name,
    'bookId' in screen ? screen.bookId : null,
    'chapterId' in screen ? screen.chapterId : null,
    'sort' in screen ? screen.sort : null,
    'title' in screen ? screen.title : null,
    'userId' in screen ? screen.userId : null,
    'roomId' in screen ? screen.roomId : null,
    'ticketId' in screen ? screen.ticketId : null,
  ]);
}

export function navigationTransition(
  state: NavigationState,
  action: NavigationAction,
): NavigationState {
  if (action.type === 'back') {
    const previous = state.history[state.history.length - 1];
    const fallback =
      action.fallback ||
      (state.screen.name !== 'explore'
        ? ({name: 'explore'} as const)
        : undefined);
    const destination = previous || fallback;
    if (!destination) return state;
    const reader = state.screen;
    const screen =
      reader.name === 'reader' && destination.name === 'detail' &&
      destination.bookId === reader.bookId
        ? {...destination, initialChapterId: reader.chapterId}
        : destination;
    return {screen, history: state.history.slice(0, -1)};
  }
  if (action.type === 'returnToReader') {
    for (let index = state.history.length - 1; index >= 0; index--) {
      const previous = state.history[index];
      if (
        previous.name === 'reader' &&
        previous.bookId === action.reader.bookId
      ) {
        return {
          screen: {
            ...previous,
            chapterId: action.reader.chapterId,
            startScrollPercent: action.reader.startScrollPercent,
          },
          history: state.history.slice(0, index),
        };
      }
    }
    const fallback = action.reader.backScreen ||
      ('backScreen' in state.screen ? state.screen.backScreen : undefined) || {
        name: 'detail',
        bookId: action.reader.bookId,
      };
    return {
      screen: {...action.reader, backScreen: fallback},
      history: state.history,
    };
  }
  const next = action.screen;
  if (state.screen.name === 'contents' && next.name === 'reader' &&
      state.screen.bookId === next.bookId) {
    let end = state.history.length;
    while (end > 0) {
      const page = state.history[end - 1];
      if ((page.name !== 'reader' && page.name !== 'contents') || page.bookId !== next.bookId) break;
      end--;
    }
    const history = state.history.slice(0, end);
    const previous = history[end - 1];
    const detail: Screen = previous?.name === 'detail' && previous.bookId === next.bookId
      ? previous
      : {name: 'detail', bookId: next.bookId};
    if (detail !== previous) history.push(detail);
    return {screen: {...next, backScreen: detail}, history};
  }
  if (JSON.stringify(state.screen) === JSON.stringify(next)) {
    return state;
  }
  if (
    action.type === 'replace' ||
    screenKey(state.screen) === screenKey(next)
  ) {
    const inherited =
      'backScreen' in state.screen &&
      'bookId' in state.screen &&
      'bookId' in next &&
      state.screen.bookId === next.bookId
        ? state.screen.backScreen
        : undefined;
    const screen =
      'backScreen' in next && next.backScreen
        ? next
        : inherited
        ? ({...next, backScreen: inherited} as Screen)
        : next;
    return {screen, history: state.history};
  }
  if (rootTabs.has(next.name)) {
    return {
      screen: next,
      history: next.name === 'explore' ? [] : [{name: 'explore'}],
    };
  }
  return {
    screen: next,
    history: [...state.history, rememberScreen(state.screen)],
  };
}
