import raw from './lines.json';
import { z } from 'zod';
import { LineSchema, type Line } from '../engine/schema.ts';

export const LINES: Line[] = z.array(LineSchema).parse(raw);
