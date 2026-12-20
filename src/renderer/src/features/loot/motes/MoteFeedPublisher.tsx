// motes/MoteFeedPublisher.tsx — the mote calculator overlay's publisher: it renders nothing and keeps the feed
// (usePublishMoteFeed.ts) current. AppCelebrations mounts it only while the overlay is open, on any tab.

import { usePublishMoteFeed } from './usePublishMoteFeed'

export default function MoteFeedPublisher(): null {
  usePublishMoteFeed()
  return null
}
