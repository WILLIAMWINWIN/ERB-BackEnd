(() => {
  const dataEl = document.getElementById('photos-data');
  const currentIdEl = document.getElementById('current-photo-id');
  const root = document.getElementById('photoDetailRoot');
  if (!dataEl || !currentIdEl || !root) return;

  const photos = JSON.parse(dataEl.textContent || '[]');
  const initialId = JSON.parse(currentIdEl.textContent || '""');
  const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ?? '';
  const albumId = root.dataset.albumId ?? '';

  let curIndex = Math.max(
    0,
    photos.findIndex((p) => p.id === initialId),
  );

  function mediaUrl(uid, filename) {
    return `/media/${encodeURIComponent(uid)}/${encodeURIComponent(filename)}`;
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value !== undefined && value !== null ? String(value) : '';
  }

  function renderRaw(prefix, uid, raw) {
    const card = document.getElementById(`${prefix}Card`);
    const img = document.getElementById(`${prefix}Img`);
    if (!card || !img) return;

    if (raw && raw.filename) {
      card.classList.remove('d-none');
      img.setAttribute('src', mediaUrl(uid, raw.filename));
      setText(`${prefix}Name`, raw.filename);
      setText(`${prefix}ISO`, raw.ISO);
      setText(`${prefix}Aperture`, raw.aperture);
      setText(`${prefix}Shutter`, raw.shutter);
      setText(`${prefix}EV`, raw.EV);
    } else {
      card.classList.add('d-none');
      img.setAttribute('src', '');
    }
  }

  function renderCurrent() {
    const item = photos[curIndex];
    if (!item) return;

    const mainImg = document.getElementById('mainPhotoImg');
    if (mainImg) {
      mainImg.setAttribute('src', mediaUrl(item.login_id, item.filename));
    }
    setText('mainName', item.filename);
    setText('mainISO', item.ISO);
    setText('mainAperture', item.aperture);
    setText('mainShutter', item.shutter);
    setText('mainEV', item.EV);

    const delBtn = document.getElementById('btnDeletePhoto');
    if (delBtn) {
      delBtn.dataset.photoId = item.id;
    }

    renderRaw('raw1', item.login_id, item.raw1);
    renderRaw('raw2', item.login_id, item.raw2);
  }

  document.getElementById('btnPrevPhoto')?.addEventListener('click', () => {
    if (curIndex <= 0) {
      alert('這是第一張照片！');
      return;
    }
    curIndex -= 1;
    renderCurrent();
  });

  document.getElementById('btnNextPhoto')?.addEventListener('click', () => {
    if (curIndex >= photos.length - 1) {
      alert('這是最後一張照片！');
      return;
    }
    curIndex += 1;
    renderCurrent();
  });

  document.getElementById('btnDeletePhoto')?.addEventListener('click', async (event) => {
    const photoId = event.currentTarget?.dataset?.photoId;
    if (!photoId) return;
    if (!confirm('確定要刪除此圖片嗎？')) return;

    try {
      const res = await fetch(`/api/photos/${encodeURIComponent(photoId)}`, {
        method: 'DELETE',
        headers: {
          Accept: 'application/json',
          'x-csrf-token': csrfToken,
        },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err?.error?.message ?? 'Failed to delete photo');
        return;
      }
      window.location.href = `/photolist?albumlist=${encodeURIComponent(albumId)}`;
    } catch {
      alert('Network error while deleting photo');
    }
  });
})();
