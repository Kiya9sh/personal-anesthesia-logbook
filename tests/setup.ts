import 'fake-indexeddb/auto';
import { afterEach } from 'vitest';
import { cleanupTestDbs } from './helpers';

afterEach(cleanupTestDbs);
