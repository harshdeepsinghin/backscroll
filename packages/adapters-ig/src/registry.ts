import { AdapterRegistry } from "@backscroll/sdk";
import type { Adapter } from "@backscroll/sdk";
import {
  blockedAdapter,
  closeFriendsAdapter,
  contactsAdapter,
  followRequestsAdapter,
  followersAdapter,
  followingAdapter,
  recentlyUnfollowedAdapter,
  removedSuggestionsAdapter,
} from "./graph.ts";
import {
  commentsAdapter,
  likedCommentsAdapter,
  likesAdapter,
  savedCollectionsAdapter,
  savesAdapter,
  storyLikesAdapter,
  storyReactionsAdapter,
  viewedPostsAdapter,
  watchedVideosAdapter,
} from "./attention.ts";
import { messagesAdapter } from "./messages.ts";
import {
  archivedPostsAdapter,
  deletedPostsAdapter,
  reelsAdapter,
  notesAdapter,
  postsAdapter,
  profilePhotosAdapter,
  storiesAdapter,
} from "./content.ts";
import {
  hashtagSearchesAdapter,
  keywordSearchesAdapter,
  linkHistoryAdapter,
  offMetaAdapter,
  profileSearchesAdapter,
} from "./curiosity.ts";
import {
  adPreferencesAdapter,
  adsClickedAdapter,
  adsViewedAdapter,
  advertisersWithContactAdapter,
} from "./ads.ts";
import {
  interestCategoriesAdapter,
  locationsOfInterestAdapter,
  recommendedTopicsAdapter,
  seeLessTopicsAdapter,
} from "./meta.ts";
import { devicesAdapter, profileAdapter, profileHistoryAdapter } from "./profile.ts";
import {
  insightsAdapter,
  loginActivityAdapter,
  profileChangesAdapter,
  shoppingAdapter,
  threadsAdapter,
} from "./security.ts";

/**
 * Order matters: the first adapter that claims a path wins. Identity-bearing
 * profile files come first so the import pipeline can learn the account's own
 * name before DM parsing, then specific datasets, then broad fallbacks.
 */
export const IG_ADAPTERS: Adapter[] = [
  profileAdapter,
  profileHistoryAdapter,
  devicesAdapter,

  interestCategoriesAdapter,
  recommendedTopicsAdapter,
  seeLessTopicsAdapter,
  locationsOfInterestAdapter,

  followersAdapter,
  followingAdapter,
  closeFriendsAdapter,
  blockedAdapter,
  recentlyUnfollowedAdapter,
  followRequestsAdapter,
  removedSuggestionsAdapter,
  contactsAdapter,

  likesAdapter,
  likedCommentsAdapter,
  savesAdapter,
  savedCollectionsAdapter,
  commentsAdapter,
  storyLikesAdapter,
  storyReactionsAdapter,
  viewedPostsAdapter,
  watchedVideosAdapter,

  keywordSearchesAdapter,
  profileSearchesAdapter,
  hashtagSearchesAdapter,
  linkHistoryAdapter,
  offMetaAdapter,

  adsViewedAdapter,
  adsClickedAdapter,
  advertisersWithContactAdapter,
  adPreferencesAdapter,

  messagesAdapter,

  postsAdapter,
  storiesAdapter,
  archivedPostsAdapter,
  deletedPostsAdapter,
  reelsAdapter,
  profilePhotosAdapter,
  notesAdapter,

  loginActivityAdapter,
  profileChangesAdapter,

  shoppingAdapter,
  insightsAdapter,
  threadsAdapter,
];

export function createIgRegistry(): AdapterRegistry {
  const registry = new AdapterRegistry();
  for (const adapter of IG_ADAPTERS) registry.register(adapter);
  return registry;
}
