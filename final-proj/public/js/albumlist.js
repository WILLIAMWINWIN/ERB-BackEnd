(() => {
  const slides = Array.from(document.querySelectorAll('.mySlides'));
  if (slides.length <= 1) return;

  let slideIndex = 0;

  function showSlide(n) {
    slideIndex = (n + slides.length) % slides.length;
    slides.forEach((slide, idx) => {
      slide.classList.toggle('d-block', idx === slideIndex);
      slide.classList.toggle('d-none', idx !== slideIndex);
    });
  }

  document.getElementById('slidePrev')?.addEventListener('click', () => showSlide(slideIndex - 1));
  document.getElementById('slideNext')?.addEventListener('click', () => showSlide(slideIndex + 1));
})();
