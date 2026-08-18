document.addEventListener('DOMContentLoaded', () => {
  const toggle = document.querySelector('.navbar-mobile-toggle');
  const navbar = document.querySelector('.navbar');
  if (toggle && navbar) {
    toggle.addEventListener('click', () => navbar.classList.toggle('open'));
  }

  document.querySelectorAll('[data-confirm]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      if (!confirm(form.getAttribute('data-confirm'))) e.preventDefault();
    });
  });

  document.querySelectorAll('[data-toggle-fields]').forEach((select) => {
    const groups = JSON.parse(select.getAttribute('data-toggle-fields'));
    const apply = () => {
      Object.entries(groups).forEach(([value, selector]) => {
        document.querySelectorAll(selector).forEach((el) => {
          el.style.display = select.value === value ? '' : 'none';
        });
      });
    };
    select.addEventListener('change', apply);
    apply();
  });
});
