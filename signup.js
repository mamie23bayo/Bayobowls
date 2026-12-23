// The email sign-up box (home page and menu page). Sign-ups are saved in Netlify under Forms, "signup".
document.querySelectorAll('.bb-signup form').forEach(function (form) {
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var email = form.elements.email, note = form.querySelector('.bb-signup-note'), btn = form.querySelector('button');
    email.value = email.value.trim();
    if (!email.value || !email.checkValidity()) {
      note.textContent = 'Please enter your email, like name@example.com.';
      email.setAttribute('aria-invalid', 'true');
      email.focus();
      return;
    }
    email.removeAttribute('aria-invalid');
    note.textContent = '';
    btn.disabled = true;
    fetch('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(new FormData(form)).toString()
    }).then(function (r) {
      if (!r.ok) throw new Error();
      form.hidden = true;
      form.parentNode.querySelector('.bb-signup-done').hidden = false;
    }).catch(function () {
      note.textContent = 'That didn\'t go through. Please try again, or email us at bayobowls@gmail.com.';
      btn.disabled = false;
    });
  });
});
