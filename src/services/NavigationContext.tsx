import {createContext, useContext, useEffect, useRef} from 'react';
import type {Screen} from '../types';
import type {ReaderRoute} from './navigation';

export type NavigationActions = {
  navigate: (screen: Screen) => void;
  replace: (screen: Screen) => void;
  goBack: (fallback?: Screen) => boolean;
  returnToReader: (reader: ReaderRoute) => void;
  registerBackHandler: (handler: () => boolean) => () => void;
};
const NavigationContext = createContext<NavigationActions | undefined>(
  undefined,
);
export const NavigationProvider = NavigationContext.Provider;

export function useNavigation() {
  const navigation = useContext(NavigationContext);
  if (!navigation) {
    throw new Error('Screen must be rendered inside NavigationProvider.');
  }
  return navigation;
}

export function useScreenBack(handler: () => boolean) {
  const {registerBackHandler} = useNavigation();
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(
    () => registerBackHandler(() => latest.current()),
    [registerBackHandler],
  );
}
