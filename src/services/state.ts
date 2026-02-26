import { ref } from "vue";

export const selectedSequence = ref<number[]>([]);
export const selectedSet = ref<Set<number>>(new Set());
export const rightPanelSearch = ref<string>("");
