(() => {
  const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ?? '';

  document.querySelectorAll('.like-toggle-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const photoId = btn.dataset.photoId;
      if (!photoId) return;

      const isCurrentlyLiked = btn.dataset.liked === 'true';
      const method = isCurrentlyLiked ? 'DELETE' : 'POST';

      btn.disabled = true;
      try {
        const response = await fetch(`/api/photos/${encodeURIComponent(photoId)}/like`, {
          method,
          headers: {
            Accept: 'application/json',
            'x-csrf-token': csrfToken,
          },
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        const nextLiked = !isCurrentlyLiked;

        btn.dataset.liked = nextLiked ? 'true' : 'false';
        btn.classList.toggle('btn-danger', nextLiked);
        btn.classList.toggle('btn-outline-danger', !nextLiked);

        const label = btn.querySelector('.like-label');
        if (label) {
          label.textContent = nextLiked ? 'Liked' : 'Like';
        }

        const countEl = document.querySelector(`[data-count-for="${photoId}"]`);
        if (countEl && typeof data.likeCount === 'number') {
          countEl.textContent = String(data.likeCount);
        }
      } catch (err) {
        console.error('Like toggle failed:', err);
      } finally {
        btn.disabled = false;
      }
    });
  });
})();
