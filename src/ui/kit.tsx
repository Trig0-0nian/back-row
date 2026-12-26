import { useId, type ButtonHTMLAttributes, type ReactElement, type ReactNode } from 'react';

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'solid' | 'line' | 'plain' | 'ink' };
export function Button({ tone = 'line', className = '', type = 'button', ...rest }: BtnProps): ReactElement {
  return <button type={type} className={`btn btn-${tone} ${className}`} {...rest} />;
}

export function Segmented<T extends string>(props: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string; disabled?: boolean }>;
  onChange: (v: T) => void;
  wrap?: boolean;
  end?: boolean;
}): ReactElement {
  const name = useId();
  return (
    <fieldset className={`seg${props.wrap ? ' seg-wrap' : ''}${props.end ? ' end' : ''}`}>
      <legend className="sr">{props.label}</legend>
      {props.options.map((o) => (
        <label key={o.value} className={o.value === props.value ? 'on' : ''}>
          <input type="radio" name={name} checked={o.value === props.value} disabled={o.disabled} onChange={() => props.onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  text: string;
  onChange: (v: number) => void;
}): ReactElement {
  const id = useId();
  const share = ((props.value - props.min) / Math.max(1e-9, props.max - props.min)) * 100;
  return (
    <div className="slider">
      <label htmlFor={id}>{props.label}</label>
      <output htmlFor={id} className="num">{props.text}</output>
      <input
        id={id} type="range" min={props.min} max={props.max} step={props.step ?? 1} value={props.value}
        aria-valuetext={props.text} style={{ ['--share' as string]: `${share}%` }}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function Select<T extends string>(props: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (v: T) => void;
}): ReactElement {
  const id = useId();
  return (
    <div className="select">
      <label htmlFor={id}>{props.label}</label>
      <select id={id} value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

export function Trouble(props: { title: string; text: string; retry?: () => void; label?: string }): ReactElement {
  return (
    <div className="trouble" role="alert">
      <strong>{props.title}</strong>
      <p>{props.text}</p>
      {props.retry && <Button onClick={props.retry}>{props.label ?? 'Try again'}</Button>}
    </div>
  );
}

export function Blank(props: { title: string; text: string; page?: boolean; children?: ReactNode }): ReactElement {
  return (
    <div className="blank">
      {props.page ? <h1>{props.title}</h1> : <strong>{props.title}</strong>}
      <p>{props.text}</p>
      {props.children}
    </div>
  );
}

export function Skeleton({ rows = 3 }: { rows?: number }): ReactElement {
  return (
    <div className="skeleton" role="status" aria-label="Working">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} style={{ width: `${92 - ((i * 23) % 41)}%` }} />
      ))}
    </div>
  );
}
