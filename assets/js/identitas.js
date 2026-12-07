
(async function () {
  const client = window.supabaseClient;

  if (!client) {
    console.error("Koneksi Supabase belum tersedia.");
    return;
  }

  try {
    const { data, error } = await client
      .from("site_settings")
      .select("logo_url, wakakur_photo_url")
      .eq("id", true)
      .single();

    if (error) throw error;

    // Memasang logo sekolah
    const logoContainer = document.querySelector(".brand-wordmark");

    if (logoContainer && data.logo_url) {
      const logo = document.createElement("img");
      logo.src = data.logo_url;
      logo.alt = "Logo SMKS Dua Putra Biinmaffo";
      logo.className = "school-logo";
      logoContainer.replaceChildren(logo);
    }

    // Memasang foto dan nama Wakakur
const photoContainer = document.querySelector(".welcome-mark");

if (photoContainer && data.wakakur_photo_url) {
  const photo = document.createElement("img");
  photo.src = data.wakakur_photo_url;
  photo.alt = "Foto Wakil Kepala Sekolah Bidang Kurikulum";
  photo.className = "wakakur-photo";

  const name = document.createElement("strong");
  name.className = "wakakur-name";
  name.textContent = "Paulus Parco Rao,S.Pd.,Gr.";

  photoContainer.replaceChildren(photo, name);
}
  } catch (error) {
    console.error("Gagal memuat identitas website:", error);
  }
})();
