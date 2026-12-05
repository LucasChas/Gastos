import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  TextInput,
  View,
  type KeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ScrollViewProps,
} from 'react-native';

/** Espacio libre entre el campo enfocado y el borde superior del teclado. */
const GAP_ABOVE_KEYBOARD = 24;

const RevealContext = createContext<(() => void) | null>(null);

/**
 * Para campos dentro de un KeyboardAwareScrollView: llamar en `onFocus` para
 * que el campo se vea aunque el teclado ya estuviera abierto.
 */
export function useRevealOnFocus(): () => void {
  return useContext(RevealContext) ?? noop;
}
const noop = () => {};

/**
 * ScrollView que mantiene visible el campo que se está escribiendo.
 *
 * Las apps de Expo son edge-to-edge: en Android la ventana NO se achica al
 * abrir el teclado, y KeyboardAvoidingView sin `behavior` deja el contenido
 * debajo del teclado. Acá se resuelve sin librerías nativas (funciona en
 * Expo Go): se agrega al final un espacio igual al alto del teclado y se
 * desplaza la vista hasta el campo enfocado.
 */
export function KeyboardAwareScrollView({ children, onScroll, ...props }: ScrollViewProps & { children: ReactNode }) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const offsetY = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const reveal = useCallback(() => {
    // En web el navegador ya desplaza el campo enfocado (y react-native-web no
    // implementa currentlyFocusedInput).
    if (Platform.OS === 'web' || typeof TextInput.State?.currentlyFocusedInput !== 'function') return;
    const top = keyboardTop.current;
    const input = TextInput.State.currentlyFocusedInput();
    if (top === null || !input) return;
    // Espera a que se aplique el espacio extra antes de medir.
    requestAnimationFrame(() => {
      input.measureInWindow((_x, y, _w, h) => {
        const overlap = y + h + GAP_ABOVE_KEYBOARD - top;
        if (overlap > 0) {
          scrollRef.current?.scrollTo({ y: offsetY.current + overlap, animated: true });
        }
      });
    });
  }, []);

  useEffect(() => {
    // iOS avisa antes de animar; Android sólo cuando ya se mostró.
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = (e: KeyboardEvent) => {
      keyboardTop.current = e.endCoordinates.screenY;
      setKeyboardHeight(e.endCoordinates.height);
      // Un pequeño margen para que el espaciador ya esté renderizado.
      setTimeout(reveal, Platform.OS === 'ios' ? 0 : 50);
    };
    const onHide = () => {
      keyboardTop.current = null;
      setKeyboardHeight(0);
    };
    const subs = [Keyboard.addListener(showEvent, onShow), Keyboard.addListener(hideEvent, onHide)];
    return () => subs.forEach((s) => s.remove());
  }, [reveal]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      offsetY.current = e.nativeEvent.contentOffset.y;
      onScroll?.(e);
    },
    [onScroll],
  );

  const context = useMemo(() => reveal, [reveal]);

  return (
    <RevealContext.Provider value={context}>
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        scrollEventThrottle={16}
        {...props}
        onScroll={handleScroll}
      >
        {children}
        {/* Permite desplazar el último campo por encima del teclado. */}
        <View style={{ height: keyboardHeight }} />
      </ScrollView>
    </RevealContext.Provider>
  );
}
