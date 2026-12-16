<script setup lang="ts">
import {
  Atom,
  BookOpen,
  FlaskConical,
  Globe,
  Languages,
  Landmark,
  Leaf,
  LibraryBig,
  Microscope,
  NotebookPen,
  Scale,
  Shapes,
} from 'lucide-vue-next';
import { subjects } from '../model';
defineProps<{ subject: string }>();
const icons = [
  Shapes,
  Languages,
  Atom,
  BookOpen,
  FlaskConical,
  Leaf,
  Landmark,
  Globe,
  Scale,
  Microscope,
  NotebookPen,
];
</script>
<template>
  <component
    :is="subject ? icons[subjects.findIndex((s) => s === subject)] || NotebookPen : LibraryBig"
    aria-hidden="true"
  />
</template>
