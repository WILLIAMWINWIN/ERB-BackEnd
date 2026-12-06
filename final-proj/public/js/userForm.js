(() => {
  const imgInp = document.getElementById('imgInp');
  const preview = document.getElementById('avatarPreview');
  if (imgInp && preview) {
    imgInp.addEventListener('change', () => {
      const file = imgInp.files?.[0];
      if (file) {
        preview.src = URL.createObjectURL(file);
      }
    });
  }

  const formEdit = document.getElementById('formEdit');
  if (formEdit) {
    formEdit.addEventListener('submit', (event) => {
      const pwd = document.getElementById('password')?.value ?? '';
      const retype = document.getElementById('reenter')?.value ?? '';
      if (pwd.length > 0 && pwd !== retype) {
        event.preventDefault();
        alert('Two password inputs are not identical. Please re-enter.');
      }
    });
  }

  const deleteBtn = document.getElementById('deleteAccountBtn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      if (!confirm('All uploaded photos will be permanently REMOVED. Do you want to delete your account?')) {
        return;
      }
      const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ?? '';
      try {
        const res = await fetch('/users/me', {
          method: 'DELETE',
          headers: {
            Accept: 'application/json',
            'x-csrf-token': csrfToken,
          },
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          alert(err?.error?.message ?? 'Failed to delete account');
          return;
        }
        window.location.href = '/login?msg=loggedout';
      } catch {
        alert('Network error while deleting account');
      }
    });
  }
})();
