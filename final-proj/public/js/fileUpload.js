(() => {
  const root = document.getElementById('fileUploadComponent');
  const maxSize = Number(root?.dataset.maxSize ?? 15 * 1024 * 1024);
  const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

  function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
  }

  function bindPreview(inputId, previewId) {
    const input = document.getElementById(inputId);
    const preview = document.getElementById(previewId);
    if (!input || !preview) return;

    input.addEventListener('change', () => {
      preview.replaceChildren();
      const file = input.files?.[0];
      if (!file) {
        preview.textContent = 'No file selected';
        return;
      }
      if (!allowedTypes.has(file.type)) {
        alert('Only JPEG, PNG, WebP, and GIF images are supported.');
        input.value = '';
        preview.textContent = 'No file selected';
        return;
      }
      if (file.size > maxSize) {
        alert(`File exceeds maximum size of ${formatSize(maxSize)}.`);
        input.value = '';
        preview.textContent = 'No file selected';
        return;
      }

      const wrapper = document.createElement('div');
      wrapper.className = 'd-flex align-items-center gap-3';

      const img = document.createElement('img');
      img.src = URL.createObjectURL(file);
      img.alt = file.name;
      img.className = 'img-thumbnail upload-preview-thumb';

      const info = document.createElement('span');
      info.textContent = `${file.name} (${formatSize(file.size)})`;

      wrapper.append(img, info);
      preview.appendChild(wrapper);
    });
  }

  bindPreview('fileInput', 'MainPreview');
  bindPreview('raw1_inputFile', 'raw1_Preview');
  bindPreview('raw2_inputFile', 'raw2_Preview');
})();
