<template>
  <div class="min-h-screen">
    <NuxtPage />
    <Toast :message="toast.message" :action="toast.action" />
  </div>
</template>

<script setup lang="ts">
useSiteHead()
const toast = useToast()
</script>
