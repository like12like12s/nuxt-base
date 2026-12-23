<template>
  <div class="min-h-screen">
    <NuxtPage />
    <Toast :message="toast.message" />
  </div>
</template>

<script setup lang="ts">
useSiteHead()
onMounted(() => startLiveSafeArea()) // once per page load: it has no stop
const toast = useToast()
</script>
