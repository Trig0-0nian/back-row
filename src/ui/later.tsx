import { lazy, type ComponentProps, type ComponentType, type LazyExoticComponent, type ReactElement } from 'react';

const broken = new Set<() => void>();

/** Forget failed downloads, so the next render asks for them again. */
export function refetch(): void {
  broken.forEach((reset) => reset());
  broken.clear();
}

/**
 * A part of the app that loads when it is first needed. A dropped connection gets one quiet
 * second try. After that the nearest Guard shows a message, and its button calls `refetch`.
 * The props of each part differ, so the type is as loose as the one React uses for `lazy`.
 */
export function later<T extends ComponentType<any>>(load: () => Promise<{ default: T }>): (props: ComponentProps<T>) => ReactElement {
  const fetch = (): Promise<{ default: T }> =>
    load()
      .catch(() => new Promise<void>((done) => setTimeout(done, 600)).then(load))
      .catch((e: unknown) => {
        broken.add(() => {
          Part = lazy(fetch);
        });
        throw e;
      });
  let Part: LazyExoticComponent<T> = lazy(fetch);
  return function Later(props) {
    const Now = Part;
    return <Now {...props} />;
  };
}
