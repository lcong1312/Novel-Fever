module.exports = {
  types: {allFiles: '*/*'},
  pickSingle: jest.fn(),
  isCancel: error => error?.code === 'DOCUMENT_PICKER_CANCELED',
};
