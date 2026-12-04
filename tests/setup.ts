import 'fake-indexeddb/auto';
import { memoryPlatform, setPlatform } from '../src/platform';

setPlatform(memoryPlatform());
