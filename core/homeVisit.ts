// core/homeVisit.ts - Counts a visit to the home page, the same anonymous way the games do.
import { trackOpen } from './analytics';

trackOpen('site');
