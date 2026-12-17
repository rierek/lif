import { Client, fetchExchange } from 'urql';
import { apiUrl } from '@/lib/paths';

export const client = new Client({ url: apiUrl('api/graphql'), exchanges: [fetchExchange] });
