<script setup lang="ts">
import { ref, onMounted } from "vue";
import { useIntersectionObserver, watchDebounced } from "@vueuse/core";
import { api } from "../services/api";
import Sortable from "sortablejs";

const items = ref<{ id: number }[]>([]);
const sortableListRef = ref<HTMLElement | null>(null);
const search = ref("");
const page = ref(1);
const isLoading = ref(false);
const hasMore = ref(true);
const loadMoreRef = ref<HTMLElement | null>(null);

onMounted(() => {
  loadData(true);

  // Listen for selects
  window.addEventListener("item-selected", (e: Event) => {
    const id = (e as CustomEvent).detail;
    if (search.value === "" || id.toString() === search.value) {
      items.value.push({ id });
    }
  });

  if (sortableListRef.value) {
    Sortable.create(sortableListRef.value, {
      animation: 150,
      ghostClass: "opacity-50",
      onEnd(evt: any) {
        const { oldIndex, newIndex } = evt;
        if (
          oldIndex === undefined ||
          newIndex === undefined ||
          oldIndex === newIndex
        )
          return;

        const elementToMove = items.value[oldIndex];
        if (!elementToMove) return;

        // Modifying local array
        items.value.splice(oldIndex, 1);
        items.value.splice(newIndex, 0, elementToMove);

        // Send move operation
        const afterItem = newIndex === 0 ? null : items.value[newIndex - 1];
        const afterId = afterItem ? afterItem.id : null;
        api.queueSelectionMove(elementToMove.id, afterId);
      },
    });
  }
});

watchDebounced(
  search,
  () => {
    page.value = 1;
    hasMore.value = true;
    loadData(true);
  },
  { debounce: 1000 },
);

async function loadData(reset = false) {
  if (isLoading.value || !hasMore.value) return;
  isLoading.value = true;

  try {
    const data = await api.fetchSelected(page.value, search.value);

    if (reset) {
      items.value = data;
    } else {
      items.value.push(...data);
    }

    if (data.length < 20) {
      hasMore.value = false;
    } else {
      page.value++;
    }
  } catch (err) {
    console.error("Failed to load selected items", err);
  } finally {
    isLoading.value = false;
  }
}

// Infinite scroll trigger
useIntersectionObserver(
  loadMoreRef,
  (entries) => {
    const isIntersecting = entries[0]?.isIntersecting;
    if (isIntersecting) {
      loadData();
    }
  },
  { threshold: 0.1 },
);

// Remove item
function deselectItem(index: number) {
  const item = items.value[index];
  if (!item) return;
  items.value.splice(index, 1);

  window.dispatchEvent(new CustomEvent("item-deselected", { detail: item.id }));
  api.queueSelectionRemove(item.id);
}
</script>

<template>
  <div
    class="flex flex-col h-[80vh] bg-slate-800/50 backdrop-blur-xl border border-slate-700/50 rounded-2xl shadow-[0_0_40px_rgba(56,189,248,0.05)] p-4 transition-all hover:border-emerald-500/30"
  >
    <div class="flex items-center gap-3 mb-4">
      <div class="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="lucide lucide-check-circle-2"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      </div>
      <h2 class="text-xl font-bold text-slate-100">Selected Items</h2>
    </div>

    <!-- Right window Search -->
    <div class="mb-4">
      <input
        v-model="search"
        type="text"
        placeholder="Filter selected..."
        class="w-full px-4 py-2.5 bg-slate-900/50 border border-slate-700 text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition duration-300 placeholder-slate-500 shadow-inner"
      />
    </div>

    <!-- Selected Container -->
    <div
      class="flex-1 overflow-y-auto overflow-x-hidden pr-2 rounded-xl custom-scrollbar flex flex-col gap-2 relative"
    >
      <div
        v-if="items.length === 0 && !isLoading"
        class="text-center py-10 text-slate-500 text-sm"
      >
        No items selected
      </div>

      <!-- List container for Sortable.js -->
      <div ref="sortableListRef" class="flex flex-col gap-2">
        <div
          v-for="(item, index) in items"
          :key="item.id"
          class="group flex items-center justify-between p-3.5 bg-emerald-900/20 hover:bg-emerald-800/40 rounded-xl cursor-grab active:cursor-grabbing border border-emerald-900/50 hover:border-emerald-500/50 transition-all duration-300"
        >
          <div class="flex items-center gap-3">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="w-5 h-5 text-slate-500 group-hover:text-emerald-400 opacity-50 transition-colors"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <line x1="4" x2="20" y1="9" y2="9" />
              <line x1="4" x2="20" y1="15" y2="15" />
            </svg>
            <span class="font-medium text-emerald-100">ID: {{ item.id }}</span>
          </div>

          <button
            @click.stop="deselectItem(index)"
            class="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors"
            title="Remove"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>
      </div>

      <div
        ref="loadMoreRef"
        class="h-10 w-full flex items-center justify-center text-slate-400"
      >
        &nbsp; <!-- for activate trigger -->
        <div
          v-if="isLoading"
          class="animate-spin w-5 h-5 border-2 border-emerald-500 border-t-transparent rounded-full"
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
