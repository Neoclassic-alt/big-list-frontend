<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { useIntersectionObserver, watchDebounced } from "@vueuse/core";
import { useInfiniteQuery, useQueryClient } from "@tanstack/vue-query";
import { api } from "../services/api";
import { selectedSet } from "../services/state";

const search = ref("");
const debouncedSearch = ref("");
const loadMoreRef = ref<HTMLElement | null>(null);
const newItemId = ref<string>("");

const queryClient = useQueryClient();

watchDebounced(
  search,
  () => {
    debouncedSearch.value = search.value;
  },
  { debounce: 1000 },
);

// бесконечная подгрузка
const { data, fetchNextPage, hasNextPage, isFetching, isFetchingNextPage } =
  useInfiniteQuery({
    queryKey: ["left-items", debouncedSearch],
    queryFn: async ({ pageParam = 1 }) => {
      // If we type locally, the actual URL search param and backend param shouldn't differ,
      // so `debouncedSearch.value` makes sure we wait for the 1 sec debounce before making the fetch call.
      const res = await api.fetchItems(
        pageParam as number,
        debouncedSearch.value,
      );
      return {
        items: res,
        nextPage: res.length === 20 ? (pageParam as number) + 1 : undefined,
      };
    },
    initialPageParam: 1,
    getNextPageParam: (lastPage) => lastPage.nextPage,
  });

const items = computed(() => {
  if (!data.value) return [];
  const seen = new Set();
  const result: { id: number }[] = [];

  for (const page of data.value.pages) {
    for (const item of page.items) {
      if (!selectedSet.value.has(item.id) && !seen.has(item.id)) {
        seen.add(item.id);
        result.push(item);
      }
    }
  }
  return result;
});

const isInitialLoading = computed(
  () => isFetching.value && !isFetchingNextPage.value,
);

// подгрузка при бесконечном скролле
useIntersectionObserver(
  loadMoreRef,
  (entries) => {
    const isIntersecting = entries[0]?.isIntersecting;
    if (isIntersecting && hasNextPage.value && !isFetchingNextPage.value) {
      fetchNextPage();
    }
  },
  { threshold: 0.1 },
);

function selectItem(item: { id: number }) {
  selectedSet.value.add(item.id);
  window.dispatchEvent(new CustomEvent("item-selected", { detail: item.id }));
  api.queueSelectionAdd(item.id);
}

function handleAdd() {
  const idNum = parseInt(newItemId.value, 10);
  if (!isNaN(idNum)) {
    api.queueAdd(idNum);
    if (search.value === "" || idNum.toString() === search.value) {
      queryClient.setQueryData(
        ["left-items", debouncedSearch.value],
        (
          oldData:
            | {
                pages: { items: { id: number }[]; nextPage?: number }[];
                pageParams: number[];
              }
            | undefined,
        ) => {
          if (!oldData || !oldData.pages || oldData.pages.length === 0)
            return oldData;
          const newPages = [...oldData.pages];
          if (!newPages[0]) return oldData;
          newPages[0] = {
            ...newPages[0],
            items: [{ id: idNum }, ...newPages[0].items],
          };
          return { ...oldData, pages: newPages };
        },
      );
    }
    newItemId.value = "";
  }
}

onMounted(() => {
  window.addEventListener("item-deselected", (e: Event) => {
    const id = (e as CustomEvent).detail;
    selectedSet.value.delete(id);
    if (search.value === "" || id.toString() === search.value) {
      queryClient.setQueryData(
        ["left-items", debouncedSearch.value],
        (
          oldData:
            | {
                pages: { items: { id: number }[]; nextPage?: number }[];
                pageParams: number[];
              }
            | undefined,
        ) => {
          if (!oldData || !oldData.pages || oldData.pages.length === 0)
            return oldData;
          const newPages = [...oldData.pages];
          if (!newPages[0]) return oldData;
          newPages[0] = {
            ...newPages[0],
            items: [{ id }, ...newPages[0].items],
          };
          return { ...oldData, pages: newPages };
        },
      );
    }
  });
});
</script>

<template>
  <div
    class="flex flex-col h-[80vh] bg-slate-800/50 backdrop-blur-xl border border-slate-700/50 rounded-2xl shadow-2xl p-4 transition-all hover:border-blue-500/30"
  >
    <div class="flex items-center gap-3 mb-4">
      <div class="p-2 bg-blue-500/20 text-blue-400 rounded-lg">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          class="w-6 h-6"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      </div>
      <h2 class="text-xl font-bold text-slate-100">Available List</h2>
    </div>

    <div class="flex flex-col gap-3 mb-4">
      <input
        v-model="search"
        type="text"
        placeholder="Filter by ID..."
        class="w-full px-4 py-2.5 bg-slate-900/50 border border-slate-700 text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition duration-300 placeholder-slate-500 shadow-inner"
      />
      <div class="flex gap-2">
        <input
          v-model="newItemId"
          type="number"
          placeholder="New Item ID"
          class="flex-1 px-4 py-2.5 bg-slate-900/50 border border-slate-700 text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition duration-300 placeholder-slate-500 shadow-inner"
          @keyup.enter="handleAdd"
        />
        <button
          @click="handleAdd"
          class="px-5 py-2.5 bg-gradient-to-br from-emerald-500 to-emerald-600 text-white font-semibold rounded-xl hover:shadow-[0_0_15px_rgba(16,185,129,0.5)] active:scale-95 transition-all outline-none"
        >
          Add
        </button>
      </div>
    </div>

    <!-- Scrollable container -->
    <div
      class="flex-1 overflow-y-auto overflow-x-hidden pr-2 rounded-xl custom-scrollbar flex flex-col gap-2 relative"
    >
      <div
        v-if="items.length === 0 && !isInitialLoading"
        class="text-center py-10 text-slate-500 text-sm"
      >
        No items found
      </div>

      <div
        v-for="item in items"
        :key="item.id"
        @click="selectItem(item)"
        class="group flex items-center justify-between p-3.5 bg-slate-700/40 hover:bg-slate-600/60 rounded-xl cursor-pointer border border-transparent hover:border-slate-500/50 transition-all duration-300"
      >
        <span class="font-medium text-slate-200 group-hover:text-blue-200"
          >ID: {{ item.id }}</span
        >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="text-slate-500 opacity-0 group-hover:opacity-100 group-hover:text-blue-400 transition-opacity translate-x-2 group-hover:translate-x-0 duration-300"
        >
          <path d="m9 18 6-6-6-6" />
        </svg>
      </div>

      <!-- Infinite Scroll Trigger -->
      <div
        ref="loadMoreRef"
        class="h-10 w-full flex items-center justify-center text-slate-400"
      >
        &nbsp;
        <!-- for activate trigger -->
        <div
          v-if="isFetchingNextPage || isInitialLoading"
          class="animate-spin w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full"
        ></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: #334155;
  border-radius: 10px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: #475569;
}
</style>
