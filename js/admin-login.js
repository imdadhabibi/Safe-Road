(() => {
'use strict';
document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('admin-login-form');
  const emailInput = document.getElementById('admin-email');
  const passwordInput = document.getElementById('admin-password');
  const submit = document.getElementById('admin-login-submit');
  const message = document.getElementById('admin-login-message');
  const client = window.safeRoadSupabase;

  if (!window.safeRoadSupabaseConfigured || !client) {
    message.textContent = 'Layanan login belum dapat terhubung. Coba muat ulang beberapa saat lagi.';
    submit.disabled = true;
    return;
  }

  async function redirectIfAdmin() {
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return false;
    if (data.user.app_metadata?.role === 'admin') {
      window.location.replace('admin.html');
      return true;
    }
    return false;
  }

  try { await redirectIfAdmin(); } catch (_) {}

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    message.textContent = 'Memeriksa akun administrator…';
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: emailInput.value.trim(),
        password: passwordInput.value
      });
      if (error) throw error;
      const user = data.user || data.session?.user;
      if (!user || user.app_metadata?.role !== 'admin') {
        await client.auth.signOut();
        throw new Error('Login berhasil, tetapi akun ini belum memiliki hak akses administrator. Hubungi pengelola SafeRoad.');
      }
      message.textContent = 'Login berhasil. Membuka dashboard…';
      window.location.replace('admin.html');
    } catch (error) {
      message.textContent = error?.message || 'Login gagal. Periksa email dan kata sandi.';
      submit.disabled = false;
    }
  });
});
})();