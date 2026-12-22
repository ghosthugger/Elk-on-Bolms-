// The start screen can be opened again from the pause menu. The run stays paused behind it, so nothing is
// reloaded: the graphics can be switched and the same run goes on where it was.
function createStartScreen({ session, status }) {
  const $ = id => document.getElementById(id);
  const intro = $('intro'), pause = $('pause');
  // Before the first start the screen is open too, but then there is no run to go back to
  const isOpen = () => session.live && intro.classList.contains('on');
  function open() {
    if (!session.paused) return;
    $('go').textContent = 'Fortsätt spela';
    $('save-resume-text').textContent = status();
    $('save-resume-row').hidden = false;
    // The save and the other players' name tags belong to the name the run was started with
    $('mp-name').disabled = true;
    $('mp-note').textContent = 'Ladda om sidan om du vill byta namn.';
    pause.classList.remove('on');
    intro.classList.add('on');
    intro.querySelector('.card').scrollTop = 0;
  }
  function backToPause() {
    intro.classList.remove('on');
    pause.classList.add('on');
  }
  $('to-start').addEventListener('click', open);
  return { isOpen, backToPause };
}
