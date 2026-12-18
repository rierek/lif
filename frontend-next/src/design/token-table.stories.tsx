import type { Meta, StoryObj } from '@storybook/react-vite';
import { TokenTable } from './token-table';

const meta = { title: 'Foundations/Tokens', component: TokenTable, parameters: { layout: 'padded' } } satisfies Meta<typeof TokenTable>;
export default meta;

export const Table: StoryObj<typeof meta> = {};
