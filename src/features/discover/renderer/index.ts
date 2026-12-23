import { api, discoverKeys, useAppQuery } from "@shared/renderer/lib/query";
import type { Language } from "@shared/types/index.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export {
  useGameDetailQuery,
  usePrefetchGameDetail,
} from "@shared/renderer/queries";
export { DiscoverPage } from "./DiscoverPage";
export { discoverKeys };

export const useFeaturedFeedQuery = (language: Language) =>
  useAppQuery(
    discoverKeys.featuredFeed(language),
    () => api().discover.getFeaturedFeed(),
    1_800_000,
  );

export const useStoreSearchQuery = (keyword: string, language: Language) => {
  const query = keyword.trim();
  return useAppQuery(
    discoverKeys.storeSearch(query, language),
    () => api().discover.searchStore(query),
    300_000,
    { enabled: query.length > 0 },
  );
};

export const useSearchHistoryQuery = () =>
  useAppQuery(discoverKeys.searchHistory, () =>
    api().discover.listSearchHistory(),
  );

function useHistoryMutation<TVariables = void>(
  mutationFn: (variables: TVariables) => Promise<string[]>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (history) =>
      queryClient.setQueryData(discoverKeys.searchHistory, history),
  });
}

export const useAddSearchHistoryMutation = () =>
  useHistoryMutation((query: string) => api().discover.addSearchHistory(query));

export const useClearSearchHistoryMutation = () =>
  useHistoryMutation(() => api().discover.clearSearchHistory());
