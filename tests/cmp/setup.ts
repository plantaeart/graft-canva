// jsdom has no <dialog> modal API: open/close the attribute, as a browser would show it.
HTMLDialogElement.prototype.showModal = function showModal() {
	this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function close() {
	this.removeAttribute('open');
	this.dispatchEvent(new Event('close'));
};
// ...nor the Popover API (the toast region and menus use it): nothing opens, nothing throws.
HTMLElement.prototype.showPopover = function showPopover() {};
HTMLElement.prototype.hidePopover = function hidePopover() {};
