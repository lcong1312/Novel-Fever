import React from 'react';
import {expect, it, jest} from '@jest/globals';
import {Pressable, ScrollView, Text} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {ReaderScreen} from '../src/screen/ReaderScreen';
import {getProgress, saveChapter} from '../src/services/storage';
import {clearAllScreenCaches} from '../src/services/screenCache';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const mockReplace = jest.fn();
jest.mock('../src/services/NavigationContext', () => ({
  useNavigation: () => ({replace: mockReplace, goBack: jest.fn()}),
}));
jest.mock('../src/screen/Icon', () => ({AppIcon: () => null}));
jest.mock('../src/services/tts', () => ({tts: {stop: async () => undefined}}));

function expectHeadings(
  tree: ReturnType<typeof renderer.create>,
  heading: string,
) {
  const labels = tree.root.findAllByType(Text).map(item => item.props.children);
  expect(labels.filter(text => text === heading)).toHaveLength(2);
}

it('updates both reader titles on navigation without repeating an existing chapter number', async () => {
  const bookId = 'numbered-reader';
  const chapters = [
    {index: 1, title: 'Thế giới khác trọng sinh'},
    {index: 2, title: 'Chương 2: Khởi đầu'},
    {index: 3, title: 'Chương 3'},
  ];
  for (const item of chapters) {
    await saveChapter({
      ...item,
      id: bookId + item.index,
      bookId,
      content: 'Nội dung.',
    });
  }
  const reader = (chapterId: string) => (
    <ReaderScreen
      key={chapterId}
      bookId={bookId}
      chapterId={chapterId}
      setScreen={jest.fn()}
    />
  );
  let tree!: ReturnType<typeof renderer.create>;
  await act(async () => {
    tree = renderer.create(reader(bookId + '1'));
  });
  expectHeadings(tree, 'Chương 1: Thế giới khác trọng sinh');
  for (const [index, heading] of ['Chương 2: Khởi đầu', 'Chương 3'].entries()) {
    const next = tree.root
      .findAllByType(Pressable)
      .find(button =>
        button
          .findAllByType(Text)
          .some(text => text.props.children === 'Chương Tiếp'),
      )!;
    act(() => {
      next.props.onPress();
    });
    const chapterId = bookId + (index + 2);
    expect(mockReplace).toHaveBeenLastCalledWith(
      expect.objectContaining({chapterId}),
    );
    await act(async () => {
      tree.update(reader(chapterId));
    });
    expectHeadings(tree, heading);
  }
  act(() => tree.unmount());
});

it.each([true, false])('resumes halfway after an immediate exit (warm cache %s)', async warm => {
  const bookId = 'resume-' + warm;
  const chapterId = bookId + '-7';
  await saveChapter({id: chapterId, bookId, index: 7, title: 'Seven', content: 'A paragraph.\n\n'.repeat(80)});
  let tree!: ReturnType<typeof renderer.create>;
  async function open() {
    await act(async () => {
      tree = renderer.create(<ReaderScreen bookId={bookId} chapterId={chapterId} setScreen={jest.fn()} />);
    });
    expectHeadings(tree, 'Chương 7: Seven');
    return tree.root.findByType(ScrollView);
  }
  const first = await open();
  const scroll = (y: number) => ({nativeEvent: {
    contentOffset: {y}, contentSize: {height: 3000}, layoutMeasurement: {height: 600},
  }});
  act(() => {
    first.props.onScrollBeginDrag();
    first.props.onScroll(scroll(1200));
    tree.unmount();
  });
  if (!warm) clearAllScreenCaches();
  const reopened = await open();
  const scrollTo = jest.fn();
  reopened.instance.scrollTo = scrollTo;
  act(() => {
    reopened.props.onScroll(scroll(0));
    if (warm) reopened.props.onLayout({nativeEvent: {layout: {height: 600}}});
    else reopened.props.onContentSizeChange(400, 3000);
    expect(scrollTo).not.toHaveBeenCalled();
    if (warm) reopened.props.onContentSizeChange(400, 3000);
    else reopened.props.onLayout({nativeEvent: {layout: {height: 600}}});
  });
  expect(scrollTo).toHaveBeenCalledWith({y: 1200, animated: false});
  act(() => tree.unmount());
  expect(await getProgress(bookId)).toMatchObject({chapterId, scrollOffset: 1200, scrollPercent: 0.5});
});
